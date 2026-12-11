#!/usr/bin/env bash
# Packages the SPF Headless plugin for WordPress → Plugins → Add New → Upload Plugin.
# Usage: backend/build-plugin-zip.sh [out-dir]   → <out-dir>/spf-headless-<version>.zip
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(cd "${1:-$here}" && pwd)"
version="$(sed -n 's/^ \* Version: *//p' "$here/wp-plugin/spf-headless/spf-headless.php")"
zip_path="$out/spf-headless-$version.zip"
rm -f "$zip_path"
(cd "$here/wp-plugin" && zip -qr -X "$zip_path" spf-headless -x '*.DS_Store')
echo "$zip_path"
