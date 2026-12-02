// Portfolio / work data.
// IMPORTANT: The live beltuz.com site has no public portfolio or case-study pages, so no
// verified client names, logos, screenshots or result metrics exist to publish. Everything
// below is a clearly-labelled SOLUTION BLUEPRINT — illustrative product concepts that show
// how Beltus approaches each engagement. They are NOT presented as delivered client work.

export const portfolioFilters = [
  { id: 'all', label: 'All Websites' },
  { id: 'saas', label: 'SaaS & Software' },
  { id: 'web', label: 'Web Platforms' },
  { id: 'commerce', label: 'E-commerce' },
  { id: 'growth', label: 'Growth & SEO' },
];

export const projects = [
  {
    slug: 'school-management-blueprint',
    title: 'School Management System',
    subtitle: 'Admissions to results in one operating system for a campus',
    category: 'saas',
    categoryLabel: 'SaaS & Software',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'blue',
    summary:
      'A multi-role campus platform where administrators handle admissions and fees, teachers mark attendance and results, and parents see progress in one place.',
    problem:
      'Schools commonly stitch together spreadsheets for admissions, a separate tool for fees and paper registers for attendance — which makes term reporting slow and error-prone.',
    approach:
      'We map the academic calendar first, then design the record model around students, sections, fee cycles and assessments. Every screen is scoped to a role so staff only see the module they need.',
    modules: [
      'Admissions & enquiry pipeline',
      'Attendance with class-level registers',
      'Fee cycles, dues and receipts',
      'Exams, marks and report cards',
      'Staff and timetable management',
      'Parent and student portal',
    ],
    stack: ['Next.js', 'Node.js', 'PostgreSQL', 'Role-based access', 'Payment gateway'],
    visual: 'dashboard',
    image: '/schoolmanagement_dashboard.png',
    imageAlt: 'School management dashboard with student, teacher, attendance, fee and academic overview panels',
  },
  {
    slug: 'hospital-management-blueprint',
    title: 'Hospital Management System',
    subtitle: 'Patient journeys, appointments and billing in one flow',
    category: 'saas',
    categoryLabel: 'SaaS & Software',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'teal',
    summary:
      'Appointment scheduling, patient records, department hand-offs and billing connected so front-desk, doctors and accounts work from the same truth.',
    problem:
      'When registration, consultation notes and billing live in different systems, patients repeat information and finance teams reconcile by hand at the end of the day.',
    approach:
      'Design around a single patient record that every department appends to, with permission tiers so clinical notes stay restricted while billing sees only what it needs.',
    modules: [
      'OPD / IPD appointment scheduling',
      'Electronic patient records',
      'Department and doctor rosters',
      'Pharmacy and inventory notes',
      'Billing, insurance and receipts',
      'Management reporting dashboard',
    ],
    stack: ['React', 'Node.js APIs', 'MySQL', 'Permission tiers', 'Audit logging'],
    visual: 'records',
    image: '/hospital_management_system.png',
    imageAlt: 'Hospital management dashboard with patient records, appointments, departments and billing overview',
  },
  {
    slug: 'hotel-booking-blueprint',
    title: 'Hotel Booking System',
    subtitle: 'Availability, rate plans and reservations with no double-booking',
    category: 'web',
    categoryLabel: 'Web Platforms',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'violet',
    summary:
      'A booking engine with live availability, seasonal rate plans, add-ons and a front-desk view — designed for direct reservations rather than OTA dependency.',
    problem:
      'Independent properties lose margin to aggregators and risk double-bookings when the front desk and the website calendar are not synced.',
    approach:
      'A single availability model powers both the public booking flow and the internal front-desk calendar, with rate plans and blackout dates managed by property staff.',
    modules: [
      'Room types and inventory calendar',
      'Seasonal rate plans and packages',
      'Direct booking checkout',
      'Front-desk check-in / check-out',
      'Housekeeping status board',
      'Revenue and occupancy reports',
    ],
    stack: ['Next.js', 'Availability engine', 'Node.js', 'Payment gateway', 'Email / SMS'],
    visual: 'calendar',
    image: '/hotel_booking_system.png',
    imageAlt: 'Hotel booking dashboard with reservations, room occupancy, guest bookings and revenue panels',
  },
  {
    slug: 'cab-booking-blueprint',
    title: 'Cab Booking System',
    subtitle: 'Dispatch, trip states and fare logic for a live fleet',
    category: 'saas',
    categoryLabel: 'SaaS & Software',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'orange',
    summary:
      'Rider app, driver app and an operations console sharing one trip state machine, so dispatch, pricing and support all read the same live data.',
    problem:
      'Fleet operators need visibility between booking and drop-off — where the vehicle is, what state the trip is in and how the fare was calculated.',
    approach:
      'Model the trip as explicit states (requested, assigned, arriving, on-trip, completed), then build each interface against that single source of truth.',
    modules: [
      'Rider booking and fare estimate',
      'Driver assignment and dispatch',
      'Live trip state tracking',
      'Fare calculation and receipts',
      'Driver earnings and payouts',
      'Ops console with incident log',
    ],
    stack: ['React Native ready', 'Node.js', 'Maps API', 'Trip state machine', 'Notifications'],
    visual: 'map',
    image: '/cab_booking_system.png',
    imageAlt: 'Cab booking dashboard with ride analytics, live trip map, fleet activity and pickup overview',
  },
  {
    slug: 'billing-application-blueprint',
    title: 'Billing & Invoicing Application',
    subtitle: 'Quotations, invoices and payment status without spreadsheet drift',
    category: 'saas',
    categoryLabel: 'SaaS & Software',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'blue',
    summary:
      'A finance workspace for quotations, recurring invoices, tax handling and payment tracking — with a client-facing view for every document.',
    problem:
      'Small teams rebuild the same invoice in a spreadsheet each month and lose track of which client has actually paid.',
    approach:
      'Templates and tax rules are configured once, then reused. Status is explicit at every step: draft, sent, due, part-paid, paid, overdue.',
    modules: [
      'Client and item catalogue',
      'Quotation to invoice conversion',
      'Tax rules and totals',
      'Recurring invoice schedules',
      'Payment status tracking',
      'Exportable statements',
    ],
    stack: ['Next.js', 'Node.js', 'PostgreSQL', 'PDF generation', 'Email delivery'],
    visual: 'invoice',
    image: '/billing_invoicing_application.png',
    imageAlt: 'Billing and invoicing dashboard showing revenue, clients, invoice status and upcoming payments',
  },
  {
    slug: 'custom-ecommerce-blueprint',
    title: 'Custom E-commerce Platform',
    subtitle: 'Catalogue, cart and checkout tuned for a specific catalogue',
    category: 'commerce',
    categoryLabel: 'E-commerce',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'violet',
    summary:
      'A storefront designed around how the product is actually bought — variants, bundles, bulk pricing or enquiry-driven checkout — rather than a generic theme.',
    problem:
      'Theme-based stores break when a catalogue needs composite products, enquiry-only items or business pricing tiers.',
    approach:
      'We model the catalogue before choosing the interface: attributes, variants, pricing rules and fulfilment paths come first, then the storefront and admin are designed around them.',
    modules: [
      'Product attributes and variants',
      'Bulk / tier pricing rules',
      'Cart, checkout and payments',
      'Order lifecycle and fulfilment',
      'Inventory and stock alerts',
      'Analytics and merchandising',
    ],
    stack: ['Next.js', 'Headless commerce', 'Payment gateway', 'Node.js', 'Search & filters'],
    visual: 'store',
    image: '/custom_ecommerce_platform.png',
    imageAlt: 'E-commerce dashboard with product catalogue, orders, sales analytics and store performance panels',
  },
  {
    slug: 'jobs-portal-blueprint',
    title: 'Job & News Portal',
    subtitle: 'Editorial workflows and high-volume listing pages',
    category: 'web',
    categoryLabel: 'Web Platforms',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'cyan',
    summary:
      'A portal pattern for two very different content types: structured listings with filters and applications, plus editorial publishing with categories and tags.',
    problem:
      'Publishing portals usually need both structured data (jobs, listings) and free-form editorial — and one template rarely serves both well.',
    approach:
      'Separate content models, shared design system: listings get schema-driven filters and applications, articles get a rich editorial layout and related-content logic.',
    modules: [
      'Employer / publisher dashboards',
      'Structured listing filters',
      'Application and resume capture',
      'Editorial categories and tags',
      'Related content and internal linking',
      'SEO schema for listings and articles',
    ],
    stack: ['Next.js', 'CMS', 'Node.js', 'JobPosting / Article schema', 'Search'],
    visual: 'listings',
    image: '/job_news_portal.png',
    imageAlt: 'Job and news portal dashboard with editorial workflows, listings, applications and publishing tools',
  },
  {
    slug: 'local-seo-growth-blueprint',
    title: 'Local Search Growth Engine',
    subtitle: 'Service-area visibility, built as a repeatable system',
    category: 'growth',
    categoryLabel: 'Growth & SEO',
    badge: 'Solution blueprint',
    year: 'Concept',
    accent: 'cyan',
    summary:
      'A local SEO operating model: location pages, business profile hygiene, schema, review capture and enquiry tracking working as one loop.',
    problem:
      'Local businesses often rank for their own brand and nothing else, because location coverage, technical hygiene and conversion tracking are handled separately.',
    approach:
      'Build the location architecture and schema first, then create genuinely useful area pages, then close the loop with call and form tracking so improvements are provable.',
    modules: [
      'Location and service-area page architecture',
      'LocalBusiness schema and NAP consistency',
      'Business profile and citation hygiene',
      'Review capture workflow',
      'Call, form and direction tracking',
      'Monthly visibility reporting',
    ],
    stack: ['Technical SEO', 'Schema / JSON-LD', 'GA4', 'Search Console', 'Content ops'],
    visual: 'search',
    image: '/local_search_growth_engine.png',
    imageAlt: 'Local search growth infographic showing location pages, map listings, schema and call tracking',
  },
];

export const projectBySlug = (slug) => projects.find((p) => p.slug === slug);
