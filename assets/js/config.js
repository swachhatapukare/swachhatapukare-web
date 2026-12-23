/* config.js — every site-wide constant lives here.
   Anything marked TODO is a placeholder that must be replaced before launch. */

window.SP = window.SP || {};

SP.config = {
  /* ------------------------------------------------------------- subdomains
     The site is published as three sites from this one repo (see
     sites.config.json + scripts/build-sites.mjs). SITE_ROLE is rewritten by
     the build to "www", "shop" or "tedx"; "local" means everything is served
     from one origin (local preview), so no cross-site behaviour kicks in. */
  SITE_ROLE: "www",
  SITES: {
    www: "https://www.swachhatapukare.com",
    shop: "https://shop.swachhatapukare.com",
    tedx: "https://tedxbistupur.swachhatapukare.com"
  },
  // Shared by all three subdomains, so the main site can show the cart count.
  COOKIE_DOMAIN: ".swachhatapukare.com",

  /* WooCommerce backend (cms.swachhatapukare.com). Used only where SITE_ROLE
     is listed in BACKEND_ROLES: the published shop site. Local previews keep
     the in-browser demo checkout and tracking. */
  API_BASE: "https://cms.swachhatapukare.com/wp-json",
  BACKEND_ROLES: ["shop"],
  /* WooCommerce state codes for India, keyed by the checkout's state names */
  STATE_CODES: {
    "Andaman and Nicobar Islands": "AN", "Andhra Pradesh": "AP", "Arunachal Pradesh": "AR",
    "Assam": "AS", "Bihar": "BR", "Chandigarh": "CH", "Chhattisgarh": "CT",
    "Dadra and Nagar Haveli and Daman and Diu": "DH", "Delhi": "DL", "Goa": "GA",
    "Gujarat": "GJ", "Haryana": "HR", "Himachal Pradesh": "HP", "Jammu and Kashmir": "JK",
    "Jharkhand": "JH", "Karnataka": "KA", "Kerala": "KL", "Ladakh": "LA", "Lakshadweep": "LD",
    "Madhya Pradesh": "MP", "Maharashtra": "MH", "Manipur": "MN", "Meghalaya": "ML",
    "Mizoram": "MZ", "Nagaland": "NL", "Odisha": "OD", "Puducherry": "PY", "Punjab": "PB",
    "Rajasthan": "RJ", "Sikkim": "SK", "Tamil Nadu": "TN", "Telangana": "TS", "Tripura": "TR",
    "Uttar Pradesh": "UP", "Uttarakhand": "UK", "West Bengal": "WB"
  },

  /* ------------------------------------------------------------------ brand */
  SITE_NAME: "SwachhataPukare Foundation",
  SITE_SHORT: "SwachhataPukare",
  TAGLINE: "Crafted for everyday use.",
  CATALOGUE_INTRO: "Handcrafted pieces from the Foundation's own catalogue.",
  LOGO_PATH: "assets/logo.png", // circular emblem, used in header + menu
  LOGO_PATH_FULL: "assets/logo-full.png", // full lock-up incl. caption line, used in the footer
  // both fall back to the SVG wordmark if the file is missing

  SOCIAL: {
    instagram: "https://www.instagram.com/swachhatapukare/",
    facebook: "https://www.facebook.com/swachhatapukare/",
    youtube: "https://www.youtube.com/channel/UCsD3NrsZJmg1laCpxBt8XPQ",
    linkedin: "https://www.linkedin.com/company/swachhatapukare/",
    x: "https://x.com/SPukare/"
  },

  WEB3FORMS_ACCESS_KEY: "4b388d46-989d-4bf2-8730-b2c0af2ad37f",

  FOUNDATION: {
    name: "SwachhataPukare Foundation",
    addressLines: [
      "HIG-276, Ward No-15, Near Bank Of Baroda",
      "Adityapur, Jamshedpur, Jharkhand 831013"
    ],
    addressOneLine:
      "HIG-276, Ward No-15, Near Bank Of Baroda, Adityapur, Jamshedpur, Jharkhand 831013",
    gst: "20ABHCS8922N1ZZ",
    phone: "+91 92345 54945 (Gaurav Anand)",
    phoneTel: "+919234554945",
    phones: [
      {
        name: "Gaurav Anand",
        display: "+91 9234554945 (Gaurav Anand)",
        tel: "+919234554945"
      },
      {
        name: "Pankaj Kumar Upadhyay",
        display: "+91 7903749984 (Pankaj Kumar Upadhyay)",
        tel: "+917903749984"
      }
    ],
    whatsapp: "919234554945",
    email: "hello@swachhatapukare.com",
    website: "https://www.swachhatapukare.com",
    hours: "Monday – Saturday, 09:00 – 18:00 IST"
  },

  /* ------------------------------------------------------------- behaviour */
  OPEN_MINI_CART_ON_ADD: true,

  /* ------------------------------------------------------------------ money */
  CURRENCY: "INR",
  // Courier/fulfilment is quoted separately — product prices never include it.
  SHIPPING_FLAT: 79, // TODO: confirm real courier rate
  FREE_SHIPPING_ABOVE: 999, // TODO: confirm real free-shipping threshold
  COD_MAX: 5000, // orders above this cannot be paid Cash on Delivery // TODO: confirm
  // TODO: confirm the GST percentage the Foundation charges
  GST_PERCENT: 5,
  COUPONS: {
    SWACHH10: { type: "percent", value: 10, label: "10% off" }
  },

  /* ----------------------------------------------------------------- impact */
  IMPACT: [
    { value: 500, suffix: "+", label: "River cleaning drives", placeholder: false },
    { value: 10, suffix: "+", label: "CSR Projects", placeholder: false },
    { value: 68, suffix: "+", label: "TEDx speakers", placeholder: false },
    { value: 5000, suffix: " kW+", label: "Solar capacity", placeholder: false }
  ],

  PARTNERS: [
    "Tata Steel",
    "Tata Communications",
    "NTPC",
    "Axis India",
    "M+ Solar by Petronas",
    "Neoperl",
    "MM Aqua",
    "Enactus",
    "Inner Wheel",
    "Utkarsh Bangla"
  ],

  /* Partner logos for the "Working alongside" marquee on the home page.
     Files live in assets/partners/ — all placed on clean white card backgrounds.
     width is the logo's max width in rem to maintain visual harmony. */
  PARTNER_LOGOS: [
    { name: "Tata Steel", src: "assets/images/partners/tatasteel.png", width: 9.5 },
    { name: "Tata Communications", src: "assets/images/partners/tatacommunications.png", width: 11 },
    { name: "NTPC", src: "assets/images/partners/NTPC.png", width: 7.5 },
    { name: "Axis India", src: "assets/images/partners/Axis india.png", width: 9.5 },
    { name: "M+ Solar by Petronas", src: "assets/images/partners/msolar by petronas.jpg", width: 9.5 },
    { name: "Neoperl", src: "assets/images/partners/neoperl.png", width: 9 },
    { name: "MM Aqua", src: "assets/images/partners/mmaqua.png", width: 9.5 },
    { name: "Enactus", src: "assets/images/partners/enactus.png", width: 10 },
    { name: "Inner Wheel", src: "assets/images/partners/innerwheel.png", width: 8.5 },
    { name: "Utkarsh Bangla", src: "assets/images/partners/utkarshbangla.png", width: 9 }
  ],

  /* ------------------------------------------------------------ testimonials */
  TESTIMONIALS: [
    {
      quote:
        "Swachhatapukare is a quintessential organisation in doing significant work to protect and conserve the river and its surrounding ecosystem, for our future generations.",
      author: "Bachendri Pal",
      role: "Padma Bhushan · Mountaineer"
    },
    {
      quote:
        "Protecting our environment is a responsibility of all individuals and organisations and not alone corporates or government. Consistent effort by the team is really commendable.",
      author: "Premlata Agarwal",
      role: "Padma Shri · Mountaineer"
    },
    {
      quote:
        "Congratulations to Swachhata Pukare team for the great work in creating environmental awareness to save our rivers.",
      author: "Vinay Pandey",
      role: "Community Well-Wisher"
    }
  ],

  /* --------------------------------------------------------------- categories */
  CATEGORIES: [
    { name: "Office Essentials", slug: "office-essentials", tint: "--c-cat-office" },
    { name: "Desk Collection", slug: "desk-collection", tint: "--c-cat-desk" },
    { name: "Home & Utility", slug: "home-utility", tint: "--c-cat-home" },
    { name: "Tabletop", slug: "tabletop", tint: "--c-cat-tabletop" },
    { name: "Heritage Collection", slug: "heritage-collection", tint: "--c-cat-heritage" },
    { name: "Lighting", slug: "lighting", tint: "--c-cat-lighting" }
  ],

  /* ------------------------------------------------------------------ nav */
  WHAT_WE_DO_CATEGORIES: [
    {
      category: "Water",
      items: [
        {
          slug: "water-hyacinth",
          href: "water-hyacinth.html",
          title: "Water Hyacinth",
          desc: "An aquatic weed turned into handcrafted raw material."
        },
        {
          slug: "river-cleaning",
          href: "river-cleaning.html",
          title: "River Cleaning",
          desc: "Cleaning drives along rivers and drains."
        }
      ]
    },
    {
      category: "Energy",
      items: [
        {
          slug: "solar-power",
          href: "solar-power.html",
          title: "Solar Power",
          desc: "Work on solar energy initiatives."
        }
      ]
    },
    {
      category: "Waste Management",
      items: [
        {
          slug: "sewage-treatment",
          href: "sewage-treatment.html",
          title: "Sewage Treatment",
          desc: "Sewage treatment plant work."
        },
        {
          slug: "dry-waste-management",
          href: "sewage-treatment.html#dry-waste",
          title: "Dry Waste Management",
          desc: "Dry waste segregation, material recovery, and recycling initiatives."
        }
      ]
    },
    {
      category: "Rural & Community",
      items: [
        {
          slug: "rural-smart-village-centres",
          href: "rural-smart-village-centres.html",
          title: "Rural Smart Village Centres",
          desc: "Sustainable rural development and village craft centres."
        },
        {
          slug: "tedxbistupur",
          href: "https://tedxbistupur.swachhatapukare.com/tedxbistupur.html",
          title: "TEDxBistupur",
          desc: "Ideas worth spreading, from Bistupur."
        }
      ]
    }
  ],

  WHAT_WE_DO: [
    {
      slug: "water-hyacinth",
      category: "Water",
      href: "water-hyacinth.html",
      title: "Water Hyacinth",
      desc: "An aquatic weed turned into handcrafted raw material."
    },
    {
      slug: "river-cleaning",
      category: "Water",
      href: "river-cleaning.html",
      title: "River Cleaning",
      desc: "Cleaning drives along rivers and drains."
    },
    {
      slug: "solar-power",
      category: "Energy",
      href: "solar-power.html",
      title: "Solar Power",
      desc: "Work on solar energy initiatives."
    },
    {
      slug: "sewage-treatment",
      category: "Waste Management",
      href: "sewage-treatment.html",
      title: "Sewage Treatment",
      desc: "Sewage treatment plant work."
    },
    {
      slug: "rural-smart-village-centres",
      category: "Rural Infrastructure",
      href: "rural-smart-village-centres.html",
      title: "Rural Smart Village Centres",
      desc: "Sustainable rural development and village craft centres."
    },
    {
      slug: "tedxbistupur",
      category: "Community",
      href: "https://tedxbistupur.swachhatapukare.com/tedxbistupur.html",
      title: "TEDxBistupur",
      desc: "Ideas worth spreading, from Bistupur."
    }
  ],

  /* ------------------------------------------------- page copy (About + WWD) */
  // Page copy for the Foundation's About and What We Do pages.
  COPY: {
    about: {
      eyebrow: "About the Foundation",
      title: "About SwachhataPukare Foundation",
      lead:
        "Founded in 2019, Swachhata Pukare is a Section 8 non-profit organization building practical, community-led solutions for environmental restoration, resilient livelihoods, and human well-being across India.",
      placeholderNote: "",
      sections: [
        {
          h: "Who We Are",
          p: [
            "Founded in 2019 by Mr. Gaurav Anand, Swachhata Pukare is a Section 8 non-profit organization dedicated to fostering sustainable development across India. We believe environmental preservation and human well-being go hand in hand.",
            "By developing cost-effective, decentralized solutions for ecological restoration while creating resilient livelihoods for women and local artisans, we bridge the gap between environmental health, social justice, and economic prosperity.",
            "We are a collective of environmental innovators, grassroots changemakers, community volunteers, and social entrepreneurs. Operating with complete transparency, our team turns complex environmental challenges into scalable, community-driven solutions."
          ]
        },
        {
          h: "Our vision and mission",
          p: [
            "Our vision is a resilient world where ecosystems are restored, communities thrive self-reliantly, and sustainable living is accessible to all.",
            "Our mission is to deliver practical, low-cost technologies and grassroots initiatives across waste, water, and energy management while fostering women's empowerment, artisan preservation, and community health."
          ]
        },
        {
          h: "Where We Work",
          p: [
            "Headquartered in Jamshedpur (Adityapur), Jharkhand, our roots run deep in the tribal and rural belts of eastern India, where urban expansion and industrialization intersect with vulnerable ecosystems.",
            "Our primary grassroots projects, river cleanups, and community livelihood centers operate across Jharkhand and neighboring regions. Our digital health initiatives and advocacy programs extend broader nationwide impact through strategic corporate and civic partnerships."
          ]
        },
        {
          h: "What We Do",
          p: [
            "Ecological waste upcycling and livelihoods: We harvest water hyacinth from choked water bodies and upcycle it into high-value handicrafts and daily-use products, providing steady income and financial independence to rural women and traditional artisans.",
            "Water conservation and cleanups: We organize recurring river cleanup drives, restore native freshwater bodies, and install decentralized, affordable sewage treatment plant solutions to protect aquatic ecosystems.",
            "Renewable energy and climate action: We design and implement community-scale solar power setups and energy-efficiency practices to reduce carbon footprints in rural clusters and urban neighborhoods.",
            "Environmental health: We deploy affordable interventions to monitor and improve local air and soil health, minimize open dumping, and promote circular waste management techniques.",
            "Digital healthcare access: In collaboration with Tata Communications, we bridge critical healthcare gaps by deploying digital medical solutions to underserved rural communities.",
            "Youth and community engagement: We curate civic platforms such as TEDxBistupur and conduct hands-on environmental education workshops to inspire the next generation of climate leaders."
          ]
        },
        {
          h: "Our Core Pillars",
          p: [
            "Planet-First Engineering: Prioritizing low-cost, scalable, and circular solutions over resource-heavy alternatives.",
            "Economic Dignity: Ensuring environmental cleanups translate directly into green jobs for rural women and artisans.",
            "Collaborative Action: Partnering with industry leaders, educational institutions, local municipalities, and volunteer networks to amplify grassroots impact."
          ]
        },
        {
          h: "Our Impact in Numbers",
          p: [
            "2019 — Year established.",
            "500+ — Community and river cleanup drives organized.",
            "Thousands — Women and artisans uplifted with sustainable livelihoods.",
            "Metric tons — Of invasive water hyacinth removed and repurposed."
          ]
        }
      ]
    },

    "water-hyacinth": {
      eyebrow: "What we do · Ecology & Livelihoods",
      title: "Water Hyacinth",
      lead:
        "The Foundation transforms water hyacinth — an aggressive invasive aquatic weed that chokes freshwater bodies — into high-value everyday handcrafted utilities, providing sustainable livelihoods for rural women's self-help groups.",
      placeholderNote:
        "Community ecological processing and artisan craft cluster model.",
      sections: [
        {
          h: "Harvesting the Invasive Weed",
          image: "assets/images/gallery/harvest-1.jpg",
          caption: "Volunteers and workers harvesting dense water hyacinth mats with sickles to unclog freshwater channels.",
          p: [
            "Water hyacinth doubles its biomass every two weeks, blanketing lakes and rivers, blocking sunlight, depleting dissolved oxygen, and suffocating aquatic biodiversity.",
            "Instead of treating it merely as toxic waste, SwachhataPukare harvests the dense weed stalks directly from choked river bends and village water bodies in Jamshedpur and surrounding regions."
          ]
        },
        {
          h: "From Weed to Weave",
          image: "assets/images/about/artisan-solution.jpg",
          caption: "Rural women artisans weaving dried water hyacinth fiber into durable, biodegradable everyday utility goods.",
          p: [
            "Harvested stems are washed, naturally sun-dried, sanitized, and carefully hand-braided. Rural women artisans are trained to weave the resilient fiber into baskets, desk organizers, file folders, and homeware.",
            "The natural fiber is strong, lightweight, flexible, and completely biodegradable, offering an elegant ecological alternative to single-use plastics."
          ]
        },
        {
          h: "Restoring Rivers & Uplifting Women",
          image: "assets/images/initiatives/hyacinth-weaving.jpg",
          caption: "Community youth and artisan cluster clearing trapped plastic debris and preparing materials for crafting.",
          p: [
            "Every product handcrafted from water hyacinth represents kilograms of invasive weed removed from choking waterways, paired with fair wages and financial independence for rural women self-help groups (SHGs).",
            "By establishing circular value chains around ecological remediation, waste becomes dignified local employment."
          ]
        }
      ],
      cta: {
        title: "See what it becomes",
        text: "Browse handcrafted pieces made genuinely from harvested water hyacinth.",
        label: "Shop the catalogue",
        href: "https://shop.swachhatapukare.com/shop.html?tag=water-hyacinth"
      }
    },

    "river-cleaning": {
      eyebrow: "What we do · Water",
      title: "River Cleaning Drives",
      lead: "The Foundation mobilises volunteers and institutional partners to keep our sacred rivers, public ghats, and urban drains free from synthetic pollution and plastic choke points.",
      placeholderNote:
        "500+ volunteer and partner-led cleaning drives across the Subarnarekha and Kharkai rivers.",
      sections: [
        {
          h: "On-Ground Cleanup Action",
          image: "assets/images/gallery/river-drive-1.jpg",
          caption: "Volunteer teams in protective gear clearing non-biodegradable waste along the Subarnarekha riverbanks.",
          p: [
            "SwachhataPukare Foundation conducts frequent community cleaning drives across riverbanks, ghats, and surrounding tributaries in Jamshedpur and neighboring districts.",
            "Volunteers remove plastic waste, discarded synthetic materials, and choked vegetation to keep river water flowing freely and protect aquatic ecosystems."
          ]
        },
        {
          h: "Mobilizing Communities & Youth",
          image: "assets/images/gallery/river-drive-2.jpg",
          caption: "Early morning river restoration drive engaging citizen volunteers, youth clubs, and partner organizations.",
          p: [
            "Anyone can participate — students, citizen volunteers, corporate groups and youth clubs. No prior experience is needed.",
            "Safety boots, protective gloves, grabbers and waste disposal bags are provided at every drive site by the Foundation team."
          ]
        },
        {
          h: "Preventing Post-Festival Contamination",
          image: "assets/images/about/hero-river-action.jpg",
          caption: "Systematic retrieval of immersed idol frameworks and synthetic decor during post-festival cleanup campaigns.",
          p: [
            "During cultural festivals, hundreds of immersed idols and synthetic decorations threaten water quality. Our dedicated retrieval task forces intercept straw, toxic paints, and plastics before they dissolve.",
            "Every volunteer receives a certificate of participation acknowledging their direct contribution to environmental conservation."
          ]
        }
      ],
      cta: {
        title: "Join the next cleaning drive",
        text: "Make an immediate, visible difference along our rivers. Register as a volunteer today.",
        label: "Volunteer now",
        href: "contact.html?subject=Volunteering"
      }
    },

    tedxbistupur: {
      eyebrow: "What we do · Community",
      title: "TEDxBistupur",
      lead: "A locally organised TEDx platform bringing pioneering ideas and changemakers to Jamshedpur.",
      placeholderNote:
        "Past & upcoming event editions, conference archives & participation options.",
      sections: [
        {
          h: "About the event",
          p: [
            "TEDxBistupur is operated under license from TED, creating a platform for innovators, researchers, social changemakers and grassroots leaders.",
            "The Foundation collaborates to curate talks centered on environmental sustainability, youth empowerment and community development.",
            "TEDxBistupur brings together thinkers and doers from Jharkhand and across India to share ideas that inspire action and civic progress."
          ]
        },
        {
          h: "Upcoming event details",
          p: [
            "Theme: Regenerative Futures — Ideas from the Heartland.",
            "Venue: Bistupur Auditorium, Jamshedpur, Jharkhand. Featuring 10 inspiring speakers across ecological innovation, youth leadership, art and technology."
          ]
        },
        {
          h: "Get involved",
          p: [
            "There are three ways to get involved: nominate a speaker doing transformative work, volunteer with our event curation team, or partner as an institutional sponsor.",
            "Reach out to our team using the link below to get involved with upcoming TEDxBistupur editions."
          ]
        }
      ],
      cta: {
        title: "Get Involved with TEDxBistupur",
        text: "Nominate a speaker doing transformative work, join our event volunteer team, or partner on upcoming editions in Jamshedpur.",
        label: "Get Involved / Nominate",
        href: "contact.html?subject=Press%20%26%20partnerships"
      }
    },

    "rural-smart-village-centres": {
      eyebrow: "What we do · Rural Infrastructure",
      title: "Rural Smart Village Centres",
      lead: "Establishing sustainable rural infrastructure hubs for craft training, clean energy, local artisan workshops, and community resilience.",
      placeholderNote:
        "Decentralized incubation hubs empowering rural artisan clusters.",
      sections: [
        {
          h: "Vision & Community Incubation",
          image: "assets/images/home/gallery-3.jpg",
          caption: "Community assembly at a rural incubation center discussing local crafts and renewable practices.",
          p: [
            "Rural Smart Village Centres are decentralized community facilities designed to foster sustainable rural living, local material processing, clean energy access, and vocational training for rural artisans.",
            "These centres serve as regional workshops where harvested water hyacinth is dried, stored, and transformed by local self-help group artisans into marketable utility craft."
          ]
        },
        {
          h: "Preserving Heritage & Green Infrastructure",
          image: "assets/images/gallery/heritage-1.jpg",
          caption: "Traditional artisan crafts and eco-friendly utility goods produced in rural training clusters.",
          p: [
            "The centres incorporate rooftop solar power, natural rainwater harvesting, and eco-friendly infrastructure, acting as living demonstration models for sustainable rural living.",
            "Local artisans receive training in design finishing, quality control, packaging, and digital catalogue access, linking village enterprise directly with urban markets."
          ]
        }
      ],
      cta: {
        title: "Partner with Us on Smart Village Centres",
        text: "Interested in supporting or learning more about Rural Smart Village Centres? Contact our project team.",
        label: "Contact project team",
        href: "contact.html"
      }
    },

    "solar-power": {
      eyebrow: "What we do · Clean Energy",
      title: "Solar Power Initiatives",
      lead: "Deploying decentralized solar power systems and rooftop arrays to provide clean, reliable energy for rural community facilities and healthcare centres.",
      placeholderNote:
        "5,000+ kW installed solar capacity across institutions and rural communities.",
      sections: [
        {
          h: "Powering Essential Services with Solar",
          image: "assets/images/gallery/solar-1.jpg",
          caption: "Community solar and green infrastructure discussions with partner leaders and technical teams.",
          p: [
            "Unreliable grid power in rural areas disrupts essential clinics, community workshops, and schools. The Foundation designs and installs low-maintenance solar installations.",
            "By providing reliable solar micro-grids, health centres maintain cold chains for critical vaccines and equipment around the clock."
          ]
        },
        {
          h: "Pioneering Sustainable Clean Energy",
          image: "assets/images/gallery/lighting-1.jpg",
          caption: "Presenting clean energy and sustainable waste strategies at national leadership conferences.",
          p: [
            "Transitioning to decentralized solar drastically cuts diesel generator reliance, slashes operating costs, and avoids thousands of tons of greenhouse emissions.",
            "The Foundation collaborates with corporate partners like M+ Solar by Petronas and Tata Communications to scale community clean energy adoption."
          ]
        }
      ],
      cta: {
        title: "Partner with us on Solar",
        text: "Talk to the Foundation about solar adoption and clean energy sustainability projects.",
        label: "Get in touch",
        href: "contact.html"
      }
    },

    "sewage-treatment": {
      eyebrow: "What we do · Water & Sanitation",
      title: "Sewage Treatment & Drainage Remediation",
      lead: "Deploying affordable, decentralized Japanese Johkasou biological wastewater treatment solutions to treat domestic sewage at source before it pollutes rivers and groundwater.",
      placeholderNote:
        "Decentralized Johkasou STP & drainage interception protecting the Subarnarekha river basin.",
      sections: [
        {
          h: "Innovative Johkasou Biological Treatment",
          image: "assets/images/about/river-crisis.jpg",
          caption: "Untreated municipal drainage and riverfront waste points requiring source-level interception.",
          p: [
            "Untreated sewage from municipal stormwater drains is a primary contributor to river pollution and ecological dead zones in freshwater streams.",
            "The Foundation champions decentralized Japanese Johkasou sewage treatment systems alongside biological filtration barriers that treat blackwater and greywater cleanly on-site without heavy chemical additives."
          ]
        },
        {
          h: "Safe Reuse & Dry Waste Recovery",
          image: "assets/images/home/gallery-5.jpg",
          caption: "Community sanitation remediation keeping non-biodegradable debris and sediment out of local waterways.",
          p: [
            "By combining anaerobic and aerobic bio-filtration chambers, hazardous pathogens and biological oxygen demand (BOD) are reduced by over 90%, allowing safe water reuse for landscaping and groundwater recharge.",
            "Through our dry waste segregation and source recovery drives, we also intercept plastics and recyclable polymers before they block drainage networks or reach riverbanks."
          ]
        }
      ],
      cta: {
        title: "Partner on this work",
        text: "Talk to the Foundation about CSR partnerships that expand decentralized water sanitation systems.",
        label: "Get in touch",
        href: "contact.html"
      }
    },
    home: {
      eyebrow: "Restoring ecosystems. Empowering communities.",
      title: "Restoring ecosystems.\nEmpowering communities.",
      lead: "Dedicated to environmental restoration, river rejuvenation, and sustainable circular livelihoods—from cleaning riverbanks and converting invasive aquatic weeds into handcrafted utility, to clean solar power and decentralized sewage treatment across India.",
      placeholderNote: "Leading environmental non-profit in Eastern India.",
      sections: [
        {
          h: "Things We Do",
          p: [
            "Four interconnected pillars driving environmental restoration, clean energy, waste management, and community livelihoods across Eastern India."
          ]
        }
      ],
      cta: {
        title: "Join Hands with SwachhataPukare",
        text: "Partner with us for CSR initiatives, volunteer in our weekly cleanups, or support sustainable artisan crafts.",
        label: "Get Involved",
        href: "contact.html"
      }
    },

    donate: {
      eyebrow: "Support the work",
      title: "Donate to SwachhataPukare",
      lead: "Your contribution directly powers river cleaning drives, water hyacinth harvesting equipment, clean solar installations, and artisan training centers across Jharkhand.",
      placeholderNote: "All donations are eligible for tax exemption under Section 80G of the Income Tax Act.",
      sections: [
        {
          h: "Where your support goes",
          p: [
            "River cleaning drives — volunteer boots, heavy-duty gloves, waste collection sacks, and transport to recycling centers.",
            "Water hyacinth upcycling — procurement of artisanal tools, looms, drying equipment, and fair-wage artisan compensation.",
            "Decentralized wastewater treatment — biological microbial culture, aeration equipment, and testing kits.",
            "Rural Smart Village Centres — artisan training facilities, community solar power units, and digital livelihood connectivity."
          ]
        },
        {
          h: "Tax exemption & compliance",
          p: [
            "SwachhataPukare Foundation is registered under Section 8 of the Companies Act, 2013 with 12A and 80G tax exemptions.",
            "Official 80G donation receipts with 10BE certificates are issued automatically for all eligible contributions."
          ]
        }
      ],
      cta: {
        title: "Need corporate CSR partnership?",
        text: "Contact our directorate for formal CSR proposals, project monitoring metrics, and impact reports.",
        label: "Contact CSR Team",
        href: "contact.html?subject=Press%20%26%20partnerships"
      }
    },

    contact: {
      eyebrow: "Say hello",
      title: "Contact SwachhataPukare Foundation",
      lead: "Questions about our handcrafted store, corporate orders, CSR partnerships, volunteering drives, or ecological technology — send a note and our team will get back to you promptly.",
      placeholderNote: "Official office hours: Monday – Saturday, 09:00 – 18:00 IST.",
      sections: [
        {
          h: "Registered Headquarters",
          p: [
            "HIG-276, Ward No-15, Near Bank Of Baroda, Adityapur, Jamshedpur, Jharkhand 831013.",
            "GSTIN: 20ABHCS8922N1ZZ · Section 8 Non-Profit Corporation."
          ]
        },
        {
          h: "Operating Hours & Response",
          p: [
            "Our operations office is open Monday through Saturday from 9:00 AM to 6:00 PM IST.",
            "We typically respond to online enquiries and emails within 24 business hours."
          ]
        }
      ],
      cta: {
        title: "Quick Corporate & Bulk Enquiries",
        text: "Ordering customized water hyacinth conference kits or corporate gifting hampers? Use our dedicated bulk form.",
        label: "Corporate Bulk Enquiry",
        href: "https://shop.swachhatapukare.com/bulk-enquiry.html"
      }
    },

    policies: {
      eyebrow: "Governance & Transparency",
      title: "Terms, Payment & Policies",
      lead: "SwachhataPukare Foundation operates with strict statutory compliance, transparent payment policies, and data privacy under the Digital Personal Data Protection Act.",
      placeholderNote: "Standard non-profit terms and consumer policies.",
      sections: [
        {
          h: "01 · Legal Terms & Conditions",
          p: [
            "SwachhataPukare Foundation is a registered Section 8 non-profit company (HIG-276, Ward No-15, Near Bank Of Baroda, Adityapur, Jamshedpur, Jharkhand 831013). By using our website, purchasing handcrafted products, or donating, you agree to these Terms.",
            "All proceeds from product sales directly fund artisan wages, rural center upkeep, and river restoration drives."
          ]
        },
        {
          h: "02 · Payment & Security",
          p: [
            "Online store transactions and donations are securely processed via encrypted payment gateways supporting UPI, Net Banking, Debit/Credit Cards, and RuPay.",
            "Cash on Delivery (COD) is available for eligible retail orders up to ₹5,000."
          ]
        },
        {
          h: "03 · Shipping & Fulfillment",
          p: [
            "Handcrafted items are prepared and dispatched within 24 to 48 business hours via reliable surface and air couriers across 28,000+ PIN codes.",
            "Standard delivery across India typically takes 3 to 5 business days. Free shipping is unlocked on orders above ₹999, with tracking updates upon dispatch."
          ]
        },
        {
          h: "04 · Cancellations & Returns",
          p: [
            "Because each water hyacinth item is individually handcrafted by rural artisans, minor variations in weave and tone are natural marks of authenticity.",
            "Damaged in transit? Report within 48 hours with unboxing photos for a full replacement or refund."
          ]
        }
      ],
      cta: {
        title: "Have questions about our policies?",
        text: "Reach out to our compliance and support desk for assistance.",
        label: "Contact Support",
        href: "contact.html"
      }
    },

    gallery: {
      eyebrow: "Field Photography",
      title: "Photographs & Drives",
      lead: "Visual documentation of our ongoing river restoration drives, water hyacinth harvesting, artisan weaving workshops, and community infrastructure installations.",
      placeholderNote: "Click any image to view in full-screen detail.",
      sections: [
        {
          h: "Living Archives",
          p: [
            "From the banks of the Subarnarekha and Kharkai to rural craft clusters in Jharkhand, every photograph represents a milestone in community-powered ecological action."
          ]
        }
      ],
      cta: {
        title: "Have photos from a volunteer drive?",
        text: "Share your high-resolution cleanup photos with our media team to be featured in the living archive.",
        label: "Send Us Photos",
        href: "contact.html?subject=Press%20%26%20partnerships"
      }
    }
  },

  /* ---------------------------------------------------------------- gallery */
  GALLERY_CATEGORIES: [
    { id: "all", label: "All Photos" },
    { id: "river-restoration", label: "River Restoration" },
    { id: "water-hyacinth", label: "Water Hyacinth & Livelihoods" },
    { id: "community-drives", label: "Community Drives" },
    { id: "tedxbistupur", label: "TEDxBistupur" },
    { id: "handcrafted-products", label: "Handcrafted Goods" }
  ],

  GALLERY: [
    // --- River Cleaning & Restoration ---
    {
      src: "assets/images/gallery/river-drive-1.jpg",
      category: "river-restoration",
      caption: "Volunteers and sanitation team clearing debris along the Subarnarekha riverbed",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/gallery/river-drive-2.jpg",
      category: "river-restoration",
      caption: "Foundation volunteers entering the river for morning water restoration",
      tint: "--c-cat-desk"
    },
    {
      src: "assets/images/gallery/home-1.jpg",
      category: "river-restoration",
      caption: "Mass community gathering of volunteers and citizens at the riverbank cleanup drive",
      tint: "--c-cat-home"
    },
    {
      src: "assets/images/gallery/office-1.jpg",
      category: "river-restoration",
      caption: "Volunteer mobilization for Subarnarekha riverbank rejuvenation",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/gallery/desk-1.jpg",
      category: "river-restoration",
      caption: "SwachhataPukare volunteer cleanup team at the river ghat",
      tint: "--c-cat-desk"
    },
    {
      src: "assets/images/gallery/heritage-1.jpg",
      category: "river-restoration",
      caption: "Retrieved sacred clay idols during post-festival cleanup to prevent river contamination",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/home/gallery-5.jpg",
      category: "river-restoration",
      caption: "Immersed idol bamboo and straw frameworks retrieved and piled on the riverbank",
      tint: "--c-cat-desk"
    },
    {
      src: "assets/images/home/gallery-4.jpg",
      category: "river-restoration",
      caption: "Volunteer assembly on the river ghat steps before the community cleanup drive",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/home/gallery-3.jpg",
      category: "river-restoration",
      caption: "River ghat awareness campaign against single-use plastic during festival immersion",
      tint: "--c-cat-home"
    },
    {
      src: "assets/images/about/hero-river-action.jpg",
      category: "river-restoration",
      caption: "Morning riverbank monitoring and restoration drive along the river ghat",
      tint: "--c-cat-desk"
    },

    // --- Water Hyacinth Harvesting & Livelihoods ---
    {
      src: "assets/images/gallery/harvest-1.jpg",
      category: "water-hyacinth",
      caption: "Harvesting dense invasive water hyacinth weeds from water bodies using sickles",
      tint: "--c-cat-home"
    },
    {
      src: "assets/images/gallery/weaving-1.jpg",
      category: "water-hyacinth",
      caption: "Volunteer wading through thick hyacinth weed mats to clear trapped river plastics",
      tint: "--c-cat-tabletop"
    },
    {
      src: "assets/images/initiatives/hyacinth-weaving.jpg",
      category: "water-hyacinth",
      caption: "Youth volunteers collecting waste cleared from hyacinth choke points into disposal bags",
      tint: "--c-cat-home"
    },
    {
      src: "assets/images/about/artisan-solution.jpg",
      category: "water-hyacinth",
      caption: "Rural women artisans crafting sustainable utility goods from dried water hyacinth stalks",
      tint: "--c-cat-tabletop"
    },

    // --- Community Drives & Sustainability ---
    {
      src: "assets/images/gallery/tabletop-1.jpg",
      category: "community-drives",
      caption: "Community tree plantation drive planting saplings near rural village facilities",
      tint: "--c-cat-tabletop"
    },
    {
      src: "assets/images/gallery/lighting-1.jpg",
      category: "community-drives",
      caption: "Keynote presentation at the CII National Conference on Sustainable Waste Management",
      tint: "--c-cat-lighting"
    },
    {
      src: "assets/images/gallery/solar-1.jpg",
      category: "community-drives",
      caption: "Founder Gaurav Anand speaking on the Sustainable Waste Management expert panel",
      tint: "--c-cat-lighting"
    },

    // --- TEDxBistupur & Youth Leadership ---
    {
      src: "assets/images/gallery/tedx-1.jpg",
      category: "tedxbistupur",
      caption: "TEDxBistupur organizing team and speakers receiving honors on stage",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/moment-stage-spotlight.jpg",
      category: "tedxbistupur",
      caption: "Environmental collaboration and sustainability MoU exchange at TEDxBistupur",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/hero-stage-backdrop.jpg",
      category: "tedxbistupur",
      caption: "Audience engaged during a TEDxBistupur ideas conference in Jamshedpur",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/moment-interactive-summit.jpg",
      category: "tedxbistupur",
      caption: "Youth volunteer team managing attendee registration at TEDxBistupur",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/moment-audience-hall.jpg",
      category: "tedxbistupur",
      caption: "Eco-friendly cotton delegate bags for TEDxBistupur attendees",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/speaker-nupur-tandon.jpg",
      category: "tedxbistupur",
      caption: "Speaker Nupur Tandon delivering an inspiring address on stage",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/speaker-rajiv-ranjan-mishra.jpg",
      category: "tedxbistupur",
      caption: "Speaker Rajiv Ranjan Mishra sharing insights on river governance",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/speaker-rashi-jamuar.jpg",
      category: "tedxbistupur",
      caption: "Speaker Rashi Jamuar addressing youth innovation and civic action",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-02.webp",
      category: "tedxbistupur",
      caption: "Presenting sustainable delegate gift bags in the TEDxBistupur hallway",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-03.webp",
      category: "tedxbistupur",
      caption: "Full cohort group photograph with stage backdrop at TEDxBistupur",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-04.webp",
      category: "tedxbistupur",
      caption: "Outdoor courtyard networking and idea exchange between attendees",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-05.webp",
      category: "tedxbistupur",
      caption: "Giant 3D TEDxBistupur red letters signature stage installation",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-06.webp",
      category: "tedxbistupur",
      caption: "Student volunteer organizing committee gathered on the main stage",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-07.webp",
      category: "tedxbistupur",
      caption: "Acoustic guitarist and musical interlude on the red dot stage",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-08.webp",
      category: "tedxbistupur",
      caption: "Auditorium wide shot during presentation on environmental innovation",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-09.webp",
      category: "tedxbistupur",
      caption: "Balcony auditorium view overlooking the TEDxBistupur audience",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-10.webp",
      category: "tedxbistupur",
      caption: "Keynote speaker presenting ideas on the signature red dot",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-13.webp",
      category: "tedxbistupur",
      caption: "Expert multidisciplinary panel discussion on sustainability and water",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-14.webp",
      category: "tedxbistupur",
      caption: "Keynote presenter greeting the auditorium from the stage",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-15.webp",
      category: "tedxbistupur",
      caption: "Daylight community gathering and conversations between talks",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-16.webp",
      category: "tedxbistupur",
      caption: "Awards and recognition ceremony honoring grassroots contributors",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-17.webp",
      category: "tedxbistupur",
      caption: "Stage lighting setup and speaker preparation at TEDxBistupur",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-18.webp",
      category: "tedxbistupur",
      caption: "Distinguished speaker addressing attendees from the podium",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-20.webp",
      category: "tedxbistupur",
      caption: "Young organizers and hosts welcoming the audience on stage",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/tedxbistupur/collage/tedx-22.webp",
      category: "tedxbistupur",
      caption: "Organizers holding commemorative mementos beside the TEDxBistupur standee",
      tint: "--c-cat-heritage"
    },

    // --- Handcrafted Products ---
    {
      src: "assets/images/products/coaster-set-1.jpg",
      category: "handcrafted-products",
      caption: "Handwoven natural water hyacinth 4-piece coaster set",
      tint: "--c-cat-tabletop"
    },
    {
      src: "assets/images/products/file-folder-1.jpg",
      category: "handcrafted-products",
      caption: "Handcrafted water hyacinth office document file folder",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/products/tea-box-1.jpg",
      category: "handcrafted-products",
      caption: "Handwoven natural fiber tea storage box",
      tint: "--c-cat-home"
    },
    {
      src: "assets/images/products/dokra-photo-frame-1.jpg",
      category: "handcrafted-products",
      caption: "Traditional Dokra lost-wax metal-cast handcrafted photo frame",
      tint: "--c-cat-heritage"
    },
    {
      src: "assets/images/products/ecoblossom-lampshade-1.jpg",
      category: "handcrafted-products",
      caption: "EcoBlossom lampshade with hand-pressed dry botanical flowers",
      tint: "--c-cat-lighting"
    },
    {
      src: "assets/images/products/utility-box-1.jpg",
      category: "handcrafted-products",
      caption: "Multi-purpose handcrafted woven storage utility box",
      tint: "--c-cat-desk"
    },
    {
      src: "assets/images/products/note-book-1.jpg",
      category: "handcrafted-products",
      caption: "Water hyacinth hardbound textured eco notebook with unbleached paper",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/products/pen-stand-1.jpg",
      category: "handcrafted-products",
      caption: "Artisan handwoven desk pen and pencil organizer",
      tint: "--c-cat-desk"
    },
    {
      src: "assets/images/products/photo-frame-1.jpg",
      category: "handcrafted-products",
      caption: "Handcrafted natural fiber photo frame with woven border",
      tint: "--c-cat-tabletop"
    },
    {
      src: "assets/images/products/slip-box-1.jpg",
      category: "handcrafted-products",
      caption: "Natural fiber desk slip note box with brass accent",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/products/slip-pad-1.jpg",
      category: "handcrafted-products",
      caption: "Executive handcrafted desk slip pad holder",
      tint: "--c-cat-office"
    },
    {
      src: "assets/images/products/tray-1.jpg",
      category: "handcrafted-products",
      caption: "Handwoven water hyacinth serving and hospitality tray",
      tint: "--c-cat-home"
    },
    {
      src: "assets/images/products/writing-pad-1.jpg",
      category: "handcrafted-products",
      caption: "Artisan eco conference writing pad with sturdy backing",
      tint: "--c-cat-office"
    }
  ],

  /* ---------------------------------------------------------------- delivery */
  // PAN India delivery partner network covering 28,000+ PIN codes across all 28 states & 8 UTs
  DISPATCH_HOURS: 24,
  DELIVERY_DAYS_MIN: 3,
  DELIVERY_DAYS_MAX: 5,
  COURIER_PARTNER: "Delivery & India Post (PAN India Delivery)",
  PINCODE_COVERAGE: 28000,
  PINCODE_COVERAGE_LABEL: "28,000+ PIN codes across PAN India (All 28 States & 8 UTs)",

  /* ------------------------------------------------------------------ misc */
  OTP_CODE: "123456",
  TRACK_TIMELINE: [
    { key: "placed", label: "Order placed", afterHours: 0 },
    { key: "packed", label: "Packed", afterHours: 6 },
    { key: "shipped", label: "Shipped", afterHours: 24 },
    { key: "out", label: "Out for delivery", afterHours: 48 },
    { key: "delivered", label: "Delivered", afterHours: 96 }
  ]
};

/* Categories helper — slug of a category name */
SP.config.categorySlug = function (name) {
  var found = SP.config.CATEGORIES.filter(function (c) { return c.name === name; })[0];
  return found ? found.slug : String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-");
};

/* Category tint variable for a category name */
SP.config.categoryTint = function (name) {
  var found = SP.config.CATEGORIES.filter(function (c) { return c.name === name; })[0];
  return found ? found.tint : "--c-cat-home";
};

/* Load custom copy overrides from localStorage (Admin CMS) */
try {
  var customCopy = (SP.config.SITE_ROLE !== "local") ? null : JSON.parse(window.localStorage.getItem("sp_custom_copy") || "{}");
  if (customCopy && typeof customCopy === "object") {
    Object.keys(customCopy).forEach(function (key) {
      if (SP.config.COPY[key]) {
        SP.config.COPY[key] = Object.assign({}, SP.config.COPY[key], customCopy[key]);
      } else {
        SP.config.COPY[key] = customCopy[key];
      }
    });
  }
} catch (e) { /* ignore */ }

/* Load custom foundation overrides from localStorage */
try {
  var customFoundation = (SP.config.SITE_ROLE !== "local") ? null : JSON.parse(window.localStorage.getItem("sp_custom_foundation") || "{}");
  if (customFoundation && typeof customFoundation === "object") {
    Object.assign(SP.config.FOUNDATION, customFoundation);
  }
} catch (e) { /* ignore */ }

/* Load custom categories from localStorage */
try {
  var customCategories = (SP.config.SITE_ROLE !== "local") ? null : JSON.parse(window.localStorage.getItem("sp_custom_categories") || "[]");
  if (Array.isArray(customCategories)) {
    customCategories.forEach(function (cat) {
      var catObj = typeof cat === "string"
        ? { name: cat, slug: cat.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""), tint: "--c-cat-office" }
        : cat;
      if (catObj && catObj.name && !SP.config.CATEGORIES.some(function (c) { return (c.name || "").toLowerCase() === catObj.name.toLowerCase(); })) {
        SP.config.CATEGORIES.push(catObj);
      }
    });
  }
} catch (e) { /* ignore */ }

/* Load custom gallery photos from localStorage */
try {
  var customGallery = (SP.config.SITE_ROLE !== "local") ? null : JSON.parse(window.localStorage.getItem("sp_custom_gallery") || "null");
  if (Array.isArray(customGallery) && customGallery.length) {
    SP.config.GALLERY = customGallery;
  }
} catch (e) { /* ignore */ }
