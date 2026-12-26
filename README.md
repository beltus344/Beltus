# Beltus — Website Redesign

A complete, production-ready redesign of [beltuz.com](https://beltuz.com) — built as a premium, multi-page
Next.js application for a Kolkata-based IT solutions and digital transformation company.

**Stack:** Next.js 15 (App Router) · React 19 · JavaScript + JSX **only** (no TypeScript, no `.ts`/`.tsx`) ·
Redux Toolkit · React Redux · Tailwind CSS · Framer Motion · GSAP · Lucide React.

---

## 1. Quick start

```bash
npm install
cp .env.example .env.local     # optional — see section 7
npm run dev                    # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

---

## 2. What was researched from the existing site

Pages analysed: `/`, `/about-us/`, `/design-development/`, `/keywords-tags-seo/`,
`/digital-marketing-lead-generation/`, `/custom-web-services-saas/`, `/contact-us/`, `/blog/`.

Business details used in this build

| Item | Value |
| --- | --- |
| Company | Beltus |
| Email | contact.beltuz@gmail.com |
| Phone | +91 94775 42637 |
| Address | Beltus India Private Limited, Room No. 02, 3rd Floor, 26 Chittaranjan Avenue, Kolkata 700012, West Bengal, India |
| Hours | Mon–Sat 10:30 AM – 7:00 PM · Sunday closed |
| Hiring | Web Designer & Web Developer · Telecallers & Sales Marketing Executives · Digital Marketing Executives |
| Services | Web design & development (static, dynamic, responsive, custom, e-commerce, UI/UX, SaaS) · SEO / keywords / tags · digital marketing & lead generation · custom web services / SaaS (school, hospital, hotel, cab, billing, job & news portals) |
| Core values | Inclusivity, Integrity, Adaptability, Excellence, Sustainability |
| Mission language | "empower businesses to embrace the digital age… bridge the gap between analog limitations and digital potential" |

**Deliberately NOT invented** (the live site has no verifiable source for these):

- No client names, logos, awards, certifications or star ratings.
- No "years of experience", project counts, headcount, traffic or revenue statistics.
- No testimonials — the homepage testimonial section explains *why* and offers verifiable commitments instead.
- **Portfolio** pages are labelled **"Solution blueprint"** concepts, not delivered client work.
- **Social links are omitted entirely** — the live site renders `href="#"` placeholders, so no profile URLs
  could be verified. Email, phone and WhatsApp are used instead.

Blog articles are original Beltus-authored educational content (no invented metrics).

---

## 3. Pages

| Route | Contents |
| --- | --- |
| `/` | Announcement bar · animated hero · tech marquee · brand intro · core services · why Beltus · technology & innovation · web showcase · featured solutions · SEO showcase · marketing & funnel · process · industries · blueprints · honest "proof" section · FAQ · CTA |
| `/about` | Story, company facts, mission/vision/approach/commitment, values, timeline, why-us, process, team note, FAQ |
| `/services` | Service hub, engagement models, process, FAQ |
| `/services/web-design-development` | Static/dynamic/responsive/custom/e-commerce/UI-UX/SaaS + interactive build-type showcase |
| `/services/seo` | Enterprise/local/technical SEO, audit, keywords, on/off-page, page speed, GSC, content strategy + animated SEO dashboard |
| `/services/digital-marketing` | Social, email, PPC, YouTube, web video, content, automation, CRO + campaign/channel panels |
| `/services/lead-generation` | Landing pages, opt-ins, geofencing, automation, CRO, nurturing + interactive funnel |
| `/services/custom-software` | School/hospital/hotel/cab/e-commerce/billing/job & news portals + SaaS product showcase |
| `/portfolio`, `/portfolio/[slug]` | 8 filterable solution blueprints with detail pages |
| `/blog`, `/blog/[slug]` | 11 articles, category filters, search, sort, related posts |
| `/contact` | Validated multi-field enquiry form, contact details, Google Map, WhatsApp, FAQ |
| `/login`, `/portal` | Employee ID login and CRM workspace with overview, contacts, pipeline, tasks, and employee management |
| `/careers` | The three advertised roles + JobPosting schema |
| `/privacy-policy`, `/terms` | Legal pages |
| `not-found`, `error`, `loading` | Custom 404, error boundary, route loading state |
| `sitemap.xml`, `robots.txt` | Generated via App Router metadata files |

---

## 4. Architecture

```
app/
  layout.jsx app/globals.css page.jsx
  about/ services/ services/[slug]/ portfolio/ portfolio/[slug]/
  blog/ blog/[slug]/ contact/ careers/ login/ portal/ privacy-policy/ terms/
  api/contact/route.js api/newsletter/route.js
  sitemap.js robots.js not-found.jsx error.jsx loading.jsx
components/
  layout/      Header, Footer, AnnouncementBar, WhatsAppFab, ScrollProgress, MotionPreferences
  navigation/  (dropdown logic lives in layout/Header)
  sections/    Hero, Marquee, BrandIntro, ServicesOverview, WhyChoose, TechInnovation,
               WebShowcase, FeaturedSolutions, SeoShowcase, MarketingShowcase, FunnelDemo,
               SaasShowcase, Process, Industries, PortfolioPreview/Grid, Testimonials,
               Faq, CtaBand, PageHero, ServiceDetail
  animations/  Reveal, StaggerGroup, WordReveal, Counter, MagneticButton, Parallax,
               NetworkCanvas, HeroVisual, ServiceVisual, ProjectVisual
  cards/       ServiceCard, ProjectCard
  forms/       ContactForm, NewsletterForm
  portal/      PortalDashboard (CRM screens; employee accounts connect to MongoDB)
  blog/        BlogExplorer
  seo/         JsonLd
  ui/          Button, Logo, Icon, TiltCard
redux/
  store.js StoreProvider.jsx
  slices/ uiSlice, navSlice, contactSlice, newsletterSlice, blogSlice, portfolioSlice
data/          site.js (verified facts), services.js, projects.js, blog.js, content.js
lib/           seo.js (metadata + JSON-LD builders), validators.js, utils.js, portalAuth.js
public/        logo.png, favicon.svg, og-image.svg, site.webmanifest
```

### Backend foundation (separate from the existing website)

The existing Next.js App Router and public website remain at the project root. The separate `backend/` folder is an Express 5 ES-module API using MongoDB through Mongoose. Its models cover users, roles and permissions, refresh sessions, activity logs, and password reset token hashes. Redis supports shared auth rate limits, Socket.IO fanout, fail-open cache-aside helpers, and BullMQ email/notification/report/cleanup queues. Employee accounts and profiles use the backend; contacts, leads, tasks, projects, departments, and invoices still need Mongo models and API routes. Run workers separately with `npm run backend:workers`. Employee creation queues the personalized PDF offer letter through the email worker; delivery status and a resend action are available in the employee profile.

### MongoDB and Cloudinary setup (Node.js 22.18+)

1. In MongoDB Atlas, create a database user and allow the backend server's IP in Network Access. Use Atlas's Connect dialog to generate a connection URI that includes the `beltuz_crm` database name. Percent-encode reserved URI characters in the username or password (for example, `@` becomes `%40`).
2. Put the URI in the existing ignored `backend/.env` as `MONGODB_URI=...`. Do not paste credentials into source files, `.env.example`, or chat. `backend/.env.example` contains placeholders only. The current Atlas URI still needs valid credentials before seeding or login can work.
3. In Cloudinary, rotate any API secret shared in chat. Set the new API environment string as `CLOUDINARY_URL` in `backend/.env`, or set all three `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` values there. Profile and directory images use public image delivery. Configure the same Cloudinary environment on the API and email workers. See the [private file rollout](#private-file-rollout).
4. Set `BOOTSTRAP_ADMIN_EMPLOYEE_ID`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` (at least 8 characters), `BOOTSTRAP_ADMIN_FIRST_NAME`, and `BOOTSTRAP_ADMIN_LAST_NAME` in the ignored `backend/.env`. Seed once to create the admin account and roles, then clear all `BOOTSTRAP_ADMIN_*` values from the file. Use a strong password; change any legacy password after first login. Run the seed command after configuring MongoDB:

```bash
npm --prefix backend install
npm run backend:db:seed
npm run backend:dev
```

For a local run outside Docker, start Redis, run `npm run backend:dev` for the API and background workers, and run `npm run dev` for Next.js in a separate terminal. The browser defaults to `/api/v1` and Next.js proxies to the API at `http://127.0.0.1:4000`. Local Redis defaults to `redis://127.0.0.1:6379`. Docker runs the worker as a separate service. See the [Docker deployment guide](deploy/README.md).

Checks:

```bash
npm run build
npm run lint
npm run backend:check
npm --prefix backend test
```

`POST /api/v1/auth/login` accepts employee or client IDs, or the admin email, with the selected account type and password. It sets HTTP-only access and refresh cookies. Passwords are bcrypt-hashed, refresh sessions are rotated and revocable, and admin-only `/api/v1/employees` and `/api/v1/clients` endpoints create and manage accounts in MongoDB. `GET /api/v1/health/live` checks API liveness. `GET /api/v1/health/ready` requires MongoDB and reports Redis as `ok`, `unavailable`, or `not-configured`; Redis failures do not make MongoDB-backed API operations unready. `GET /api/v1/ops/queues` reports queue counts and requires the `jobs.monitor` permission. Mongoose creates indexes automatically in development; in production, provision and review indexes as part of deployment. Contacts, leads, tasks, and profile preferences remain browser-local for now.

### Private file rollout

The API uploads attendance photos and thumbnails, offer letters, payslips, prior salary slips, receipts and qualification documents as authenticated raw Cloudinary files. It keeps references and metadata in MongoDB. The API checks the caller's permissions before returning file bytes. The worker fetches email attachments using the same private storage credentials. Profile photos and blog images retain their existing public delivery.

1. From `backend/`, run `npm run db:stage:private-files` to count existing MongoDB binaries. For a database that still needs migration, run `npm run db:stage:private-files -- --stage` once. This uploads copies, downloads and verifies each against the original, and records a pending rollout for this database and Cloudinary environment. Reruns reuse matching references.
2. Configure the same MongoDB, Redis and Cloudinary settings on the production API and worker. Both need `NODE_ENV=production`. Drain and replace old workers first, then switch the API. Avoid overlapping old API writers during the switch.
3. The upgraded worker reports readiness after connecting to the queues and authenticating with Cloudinary. On startup and once per minute the API checks for a pending rollout and a recent worker signal. It verifies each file again, handles changed or newly added originals, and removes each binary only if the bytes and reference are still unchanged. A failed check leaves the affected original available for retry. The logs report completion and the count command should then show zero binaries. Keep both services on versions that support private file references after cutover.

File removal is queued in MongoDB when a record is deleted or a file is replaced. Cleanup rechecks ownership after commit and retries provider failures after five minutes. Unclaimed qualification uploads expire after 24 hours. Existing unrelated assets are outside this process. Monitor `file_cleanup` for persistent retries and provision an index on `due` in production.

### Redux Toolkit usage (global state only)

| Slice | Owns |
| --- | --- |
| `ui` | Mobile menu open, services accordion, announcement dismissal, reduced-motion flag, scroll state |
| `nav` | Active section, services dropdown, last visited service |
| `contact` | Enquiry form fields, field errors, async submit status |
| `newsletter` | Email, submit status, message/error |
| `blog` | Category filter, search query, sort order |
| `portfolio` | Active category filter, view mode |

Purely visual state (open FAQ item, active showcase tab, hover/tilt) stays local to components.

---

## 5. Design system

- **Palette** — charcoal `ink` (#04050A–#141B2E), warm orange (#E8834E), peach (#F2A779),
  cream and warm mist neutrals. Inspired by the supplied Shape.ai reference. Balanced light/dark sections (dark heroes and mid-page bands,
  light content sections) so the site is never uniformly dark.
- **Type** — Inter and Plus Jakarta Sans font stacks with system UI fallbacks; production builds do not fetch fonts from Google.
- **Tokens** in `tailwind.config.js`: colours, 0–100 opacity scale, glow shadows, keyframes
  (float, marquee, pulse-ring, dash, grid-move), `ease-premium` timing curve.
- **Components** in `globals.css`: `.btn-primary`, `.btn-ghost-dark/light`, `.card-dark`,
  `.eyebrow`, `.section`, `.h1/.h2/.h3`, `.lead`, `.text-gradient`, `.grid-lines`, `.prose-beltus`.

---

## 6. Animation inventory

- **Hero:** canvas node-network with pointer-reactive links, orbiting rings, staggered word-mask headline
  reveal, floating glass dashboard with animated chart paths, floating metric chips, parallax glows.
- **Scroll:** `Reveal` (blur + translate), `StaggerGroup` stagger cards, `Parallax` (framer `useScroll`),
  animated counters component (only used with substantiated values — currently none on the homepage).
- **Service-specific:** wireframe→finished UI morph (web), keyword network + ranking path (SEO),
  campaign bars (marketing), funnel with descending particles (lead gen), module panels (SaaS),
  search-dashboard progress bars (SEO page), interactive acquisition funnel (lead-gen page),
  interactive build-type code panel (web page), SaaS operations dashboard mock (software page).
- **Hover:** 3D tilt cards, gradient border illumination, icon rotate/lift, arrow slides,
  magnetic buttons, nav active indicator.
- **Navigation:** transparent→solid header on scroll, animated dropdown, slide-over mobile menu.
- **Performance/accessibility:** canvas pauses off-screen (IntersectionObserver), node count scales with
  viewport, DPR capped at 2, all animation respects `prefers-reduced-motion` (Framer `useReducedMotion`
  + global CSS override), no WebGL, GPU-friendly transforms only.

---

## 7. Form delivery with Brevo

- The Next.js contact route validates submissions, filters the honeypot, and limits each IP to five requests per ten minutes. Brevo sends enquiries to `CONTACT_TO_EMAIL`, which defaults to `contact.beltuz@gmail.com`. Replies go to the visitor's email address.
- The Next.js newsletter route uses the CRM API to record the signup in MongoDB and send a Brevo confirmation email.
- The CRM API and workers use Brevo for password resets, account emails, employee offer letters, quotes, and invoices. Quote, invoice, and offer-letter emails include their PDFs.

Set `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and optionally `BREVO_SENDER_NAME` in the Next.js and backend environments. For local development, use `.env.local` and `backend/.env`. For deployment, set them on the frontend, backend API, and worker services. Use a sender registered and verified in Brevo. Set `CRM_API_INTERNAL_URL` on Next.js to the CRM API origin if it is hosted separately.

---

## 8. SEO implementation

- Per-page `metadata` via `lib/seo.js` → unique title, description, canonical, Open Graph, Twitter card,
  robots directives (correct `title.absolute` so no duplicated "| Beltus").
- JSON-LD: `Organization`, `ProfessionalService` (LocalBusiness with address, geo, opening hours),
  `Service` per service page, `BreadcrumbList`, `FAQPage`, `BlogPosting`, `Blog`, `JobPosting`.
- `app/sitemap.js` (38 URLs) and `app/robots.js` generated at build time.
- Semantic landmarks (`header`/`nav`/`main`/`footer`/`article`), single `h1` per page, skip-to-content link,
  labelled form controls, `aria-expanded`/`aria-pressed`/`aria-live` on interactive UI, decorative SVGs
  `aria-hidden`, SVG art with `role="img"` + label.
- Nothing is `noindex` except 404s/error pages; all internal links crawl clean (verified).

---

## 9. QA performed (headless Chromium)

- 34 internal routes crawled — **0 broken links, 0 console errors, 0 failed requests**.
- All pages: exactly one `h1`, no images without `alt`, no unlabelled buttons/links, labels on all inputs.
- Mobile (390×844): no horizontal overflow on any checked route; mobile menu + services accordion verified.
- Contact form: empty submit → 7 field errors; bad email/phone/short message → specific errors;
  valid submit → webhook received → success panel rendered. Newsletter → success message.
- Desktop dropdown, portfolio filter, blog search/filter all verified via screenshots.
- Production build: 38 static/dynamic routes, first-load JS 102 kB shared (largest page ≈344 kB with
  Framer Motion + GSAP available for advanced motion).

---

## 10. Deployment notes

### CRM workspace (beginner map)

The `/portal` page is the CRM workspace. The admin directory, tasks and profile preferences are stored in the browser under `beltus-crm-data-v1`. Admin-created employee and client accounts are saved in MongoDB through the backend API. `lib/portalAuth.js` uses backend authentication with HTTP-only cookies to keep session tokens out of browser local storage.

Current features:

- Overview cards for contacts, open opportunities, pipeline value, and outstanding tasks.
- Admins can search, add and permanently delete contacts in **Contacts → All contacts**. Confirming deletion removes the selected entry from the browser workspace. Client accounts, quotes and other contacts with the same email are unaffected.
- Employee and client account sections create MongoDB-backed accounts with generated IDs and bcrypt-protected passwords. Employee profiles and qualification file metadata are stored in MongoDB; qualification documents are uploaded as private Cloudinary assets. Workspace profile photos are uploaded to Cloudinary and their asset metadata is saved on the signed-in user record in MongoDB.
- Sales pipeline with New, Qualified, Proposal, Won, and Lost stages; move a deal using its stage menu.
- Follow-up task list with completion controls and a simple add-task action.
- Responsive layout for desktop and mobile.

Contacts, leads, tasks, and workspace profile preferences remain local to the current browser. Employee accounts and profiles are stored in MongoDB; passwords are bcrypt-hashed and never returned by the API. Server-side permissions protect employee management. Back up MongoDB and use HTTPS with `COOKIE_SECURE=true` in production. Contacts, leads, and tasks still need MongoDB persistence and user ownership before they can be shared safely across staff. Contact-form submissions currently go to the configured webhook/email transport and are not automatically imported into the CRM.

### Quick code guide

- `app/` defines URL routes. `app/portal/page.jsx` loads the CRM dashboard; `app/login/page.jsx` displays the login.
- `components/` holds reusable page pieces. `components/portal/PortalDashboard.jsx` is the CRM interface.
- `lib/` holds helper logic. `lib/portalAuth.js` calls backend authentication; `lib/validators.js` validates contact forms; `lib/seo.js` builds page metadata.
- `data/` contains the website's static text, services, project examples, and blog entries.
- `redux/` manages shared website UI state. The CRM prototype uses React component state because its data is currently local to the dashboard.
- `app/api/` contains server routes for website contact and newsletter form delivery. These are not a CRM database.
- `public/` contains images and other static files.

### Configuration to review

1. Copy `.env.example` to `.env.local`; set the frontend Brevo values in `.env.local`, and keep that file out of version control.
2. Set `NEXT_PUBLIC_SITE_URL` to the deployed site URL.
3. Configure `backend/.env` with a working MongoDB URI and one-time `BOOTSTRAP_ADMIN_*` values, then run `npm run backend:db:seed` to create the first admin. Employee accounts are database-backed; other CRM data remains browser-local.
4. Configure Brevo on the frontend, API, and workers as described in section 7. Password reset links expire after 15 minutes, are consumed once, and are represented in MongoDB by token hashes.
5. Set `CRM_API_INTERNAL_URL` on the Next.js server if the backend is not on `127.0.0.1:4000`.

1. The canonical URLs, sitemap, and Open Graph metadata default to `https://beltus.in`. Set `NEXT_PUBLIC_SITE_URL` before building if the canonical origin changes.
2. Configure Brevo and the CRM API origin (section 7).
3. Add verified social profile URLs to `data/site.js` (`socials`) plus the footer once they exist.
4. `npm run build && npm start` — deployable to Vercel, Node host, or any platform supporting Next.js 15.
5. Replace `public/og-image.svg` with a 1200×630 PNG/JPG if your social platforms prefer raster images.
6. The site chatbot answers using Beltus website information and does not require an external AI API key.
