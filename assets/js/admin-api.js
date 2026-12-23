/* admin-api.js — the Operations Portal's link to WordPress / WooCommerce.

   Live mode (the published shop site): staff sign in on cms.swachhatapukare.com
   (WordPress login with two-factor), and every call carries that login cookie
   plus a REST nonce from /spf/v1/session. WordPress checks each permission.

   Demo mode (local previews): no backend; the portal keeps its sample data in
   this browser, as before. */

(function (SP) {
  "use strict";

  var cfg = SP.config;
  var session = null;

  function live() {
    return !!cfg.API_BASE && (cfg.BACKEND_ROLES || []).indexOf(cfg.SITE_ROLE) !== -1;
  }

  function OpsError(message, status, code, data) {
    this.message = message;
    this.status = status || 0;
    this.code = code || "";
    this.data = data || null;
  }
  OpsError.prototype = Object.create(Error.prototype);

  function stripTags(s) {
    var div = document.createElement("div");
    div.innerHTML = String(s || "");
    return (div.textContent || "").trim();
  }

  function parse(res) {
    return res.text().then(function (text) {
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      return { res: res, data: data };
    });
  }

  /* GET /spf/v1/session → { user, can, nonce, logout_url } or a sign-in link */
  function loadSession() {
    return fetch(cfg.API_BASE + "/spf/v1/session", {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" }
    }).then(parse, function () {
      throw new OpsError("The CMS could not be reached. Check your connection and try again.");
    }).then(function (r) {
      if (r.res.ok && r.data && r.data.nonce) {
        session = r.data;
        return session;
      }
      session = null;
      var d = r.data || {};
      throw new OpsError(stripTags(d.message) || "Please sign in.", r.res.status, d.code, d);
    });
  }

  /* The CMS runs on shared hosting that serves about one request at a time:
     a burst of fifteen makes some time out with error pages. At most two
     requests are in flight; the rest wait their turn. */
  var MAX_IN_FLIGHT = 2;
  var inFlight = 0;
  var waiting = [];
  function queued(job) {
    return new Promise(function (resolve, reject) {
      waiting.push(function () {
        inFlight++;
        var done = function () { inFlight--; if (waiting.length) waiting.shift()(); };
        job().then(function (v) { done(); resolve(v); }, function (e) { done(); reject(e); });
      });
      if (inFlight < MAX_IN_FLIGHT) waiting.shift()();
    });
  }
  function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* Any REST call. path starts with "/" (e.g. "/wc/v3/products").
     body: object (JSON), FormData, or File/Blob (raw upload). */
  function request(method, path, body, opts, retried) {
    opts = opts || {};
    if (!session) return Promise.reject(new OpsError("Please sign in.", 401, "spf_signed_out"));
    // Every call is a "simple" cross-site request, so the browser sends it
    // without a CORS pre-check (OPTIONS): on the shared host pre-checks fail
    // at random, the firewall refuses PUT, PATCH, DELETE and text/plain
    // bodies, and WordPress refuses a pre-check that carries ?_method=.
    //   - the nonce goes in the address (?_wpnonce=), not in a header;
    //   - edits go as POST, with ?_method= where the route needs it;
    //   - a save's JSON goes as one form field (_spf_json), which the plugin
    //     (0.3.2+, session.transport "form") turns back into the body;
    //   - an upload goes as a multipart form with a "file" field.
    var form = session.transport === "form";
    var headers = { Accept: "application/json" };
    var url = cfg.API_BASE + path;
    var add = function (k, v) { url += (url.indexOf("?") === -1 ? "?" : "&") + k + "=" + encodeURIComponent(v); };
    var payload;
    if (typeof Blob !== "undefined" && body instanceof Blob && !(body instanceof FormData)) {
      payload = new FormData();
      payload.append("file", body, (opts.filename || "upload").replace(/["\\\r\n]/g, ""));
    } else if (body instanceof FormData) {
      payload = body;
    } else if (body !== undefined && body !== null) {
      if (form) {
        payload = new URLSearchParams();
        payload.append("_spf_json", JSON.stringify(body));
      } else {
        payload = JSON.stringify(body);
        headers["Content-Type"] = "application/json";
      }
    }
    var wire = method === "GET" ? "GET" : "POST";
    if (form) {
      add("_wpnonce", session.nonce);
      if (method === "PUT" || method === "PATCH" || method === "DELETE") add("_method", method);
    } else {
      // Plugin older than 0.3.2: the nonce must go in the header. POST is
      // accepted as an edit by WooCommerce, WordPress and the enquiry routes.
      headers["X-WP-Nonce"] = session.nonce;
      if (method === "DELETE") add("_method", method);
    }
    var send = function () {
      return fetch(url, {
        method: wire,
        credentials: "include",
        cache: "no-store",
        headers: headers,
        body: payload
      });
    };
    // A read that fails at the network level, or that the busy shared server
    // answers with an error page (5xx), is tried once more after a pause.
    var reads = method === "GET";
    return queued(function () {
      return send().then(function (res) {
        if (reads && res.status >= 500) return pause(2000).then(send);
        return res;
      }, function (err) {
        if (reads) return pause(2000).then(send);
        throw err;
      });
    }).then(parse, function () {
      throw new OpsError("The CMS could not be reached. Check your connection and try again.");
    }).then(function (r) {
      if (r.res.ok) {
        if (opts.withHeaders) return { data: r.data, headers: r.res.headers };
        return r.data;
      }
      var d = r.data || {};
      // Expired nonce (it lasts about a day): fetch a fresh one once.
      if (!retried && (d.code === "rest_cookie_invalid_nonce" || r.res.status === 401)) {
        return loadSession().then(function () {
          return request(method, path, body, opts, true);
        });
      }
      throw new OpsError(stripTags(d.message) || ("Request failed (" + r.res.status + ")."), r.res.status, d.code, d);
    });
  }

  /* All pages of a WP/WC collection (per_page 100). */
  function getAll(path, max) {
    max = max || 2000;
    var sep = path.indexOf("?") === -1 ? "?" : "&";
    var out = [];
    function page(n) {
      return request("GET", path + sep + "per_page=100&page=" + n, null, { withHeaders: true }).then(function (r) {
        out = out.concat(r.data || []);
        var pages = Number(r.headers.get("X-WP-TotalPages") || 1);
        if (n < pages && out.length < max) return page(n + 1);
        return out;
      });
    }
    return page(1);
  }

  function can(area) {
    return !!(session && session.can && session.can[area]);
  }

  SP.ops = {
    live: live,
    loadSession: loadSession,
    session: function () { return session; },
    can: can,
    request: request,
    get: function (path, opts) { return request("GET", path, null, opts); },
    post: function (path, body, opts) { return request("POST", path, body, opts); },
    put: function (path, body, opts) { return request("PUT", path, body, opts); },
    del: function (path, opts) { return request("DELETE", path, null, opts); },
    getAll: getAll,
    OpsError: OpsError
  };
})(window.SP);
