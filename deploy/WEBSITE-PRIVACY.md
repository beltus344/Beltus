# Website privacy and analytics

The footer's Cookie settings control opens the same preferences panel as the banner. A signed, HTTP-only first-party preference cookie records the choice, categories, policy versions, and time for up to 180 days. The disclosed Accept All Cookies action includes Visitor Analytics. Customize Preferences offers an independent Visitor Analytics toggle, and an opt-in issues a separate HTTP-only token. Existing standard-only decisions retain their original scope. A stale checkbox or old Accept All request without a current Visitor Analytics enable action cannot issue a grant. An identifier-free pending-choice flag pauses optional tracking across same-origin tabs during a save, and supported browsers serialize simultaneous saves using Web Locks.

## Data and retention

| Data | How it is collected | Default retention |
| --- | --- | --- |
| Consent choices | Daily counts by policy version, action, and optional choices | 90 days |
| Opt-in public page views | Daily counts by approved page bucket, coarse source, and policy version | 30 days |
| Basic server page requests | Daily counts by approved page bucket and coarse source, when explicitly enabled | 30 days |
| Detailed visitor sessions and token grants | Explicit Visitor Analytics opt-in, with random browser IDs, public page groups, timestamps, coarse device and source, and optional verified country code | 30 days from opt-in |
| Visitor Analytics decisions | Anonymous daily counts of opt-ins, declines, and withdrawals by policy versions | 90 days |
| Duplicate protection | Hash of a single-use random event nonce, with no visitor or navigation properties | 10 minutes |

The traffic series overlap in coverage. Report each independently. The server series counts eligible public document requests observed by Next.js. SPA navigation can contribute to opt-in series. Direct includes requests with an unavailable referrer. Dynamic blog and portfolio URLs roll up into page groups. Authenticated portal and reset-password pages, query strings, raw referrers, IP addresses, device fingerprints, and account details are excluded. The server collector skips known bots, speculative loads, health checks, and requests carrying Beltus sign-in cookies. Bot filtering is approximate.

Detailed reports are restricted to the existing Super Admin role with `system.manage`. A unique visitor is a browser with a retained random ID. New and returning counts can overlap when the same browser has its first and a later session in range. After 30 minutes without an observed event, the next page view or trusted input on a known public page starts a session. Input starts no page view. Duration is elapsed time between observed events, with trusted input sent only while visible and throttled to one event per 30 seconds. A single observed event has a duration of zero. Sessions and their totals belong to the UTC day they began. Coarse device, browser, OS, country, and entry referrer come from the first recorded event. The browser cookie holds a random bearer token. MongoDB stores its hash separately from the random reporting ID. Browser or cookie resets affect counts. Aggregate records have no link to the new reports.

Unchecking Visitor Analytics or withdrawing optional consent deletes the presented token grant and its linked sessions in one MongoDB transaction. The token can no longer authorize events. Withdrawal is independent of index creation and the anonymous consent counter. Anonymous decision totals remain subject to their TTL. TTL indexes remove expired data asynchronously, and reports exclude expired rows immediately. Review backup access and retention separately. The application creates indexes on first collection write, and the API account needs index creation and the session deletion privileges used for revocation. Analytics writes and revocation require a MongoDB replica set, including Atlas. [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)

Existing buckets and visitor grants keep their stored expiry when retention settings change. Standard cookie preferences and withdrawal remain available when the consent rate limit is reached. New Visitor Analytics opt-ins return HTTP 429 until the rate limit resets.

The Accept All rate divides recorded Accept All decisions by the recorded Accept All, Reject Optional, and Customize decisions. The overall category rates include withdrawals in their denominator. The separately reported Accept All decisions that included Visitor Analytics and the grant, decline, and withdrawal counters keep older standard-only choices distinct from detailed tracking consent.

Browser Sentry is enabled only for public pages after performance consent and only where a browser DSN is configured. Transport and event filters stop optional uploads when this consent is withdrawn. The Contact page loads the Google Maps iframe automatically, independently of the site's optional cookie settings. Check the Google and Sentry terms, processor arrangements, regional settings and retention before enabling these services in production. The marketing toggle records permission only. Beltus includes no advertising tag.

## Runtime configuration

| Variable | Service | Purpose |
| --- | --- | --- |
| `WEBSITE_CONSENT_POLICY_VERSION` | Frontend and API | Defaults to `2026-12-v1`. Change together when a material policy change requires a fresh choice. |
| `WEBSITE_AGGREGATE_STATS_ENABLED` | Frontend and API | Defaults to `false`. Both services must explicitly enable basic counting. |
| `WEBSITE_AGGREGATE_NOTICE_VERSION` | Frontend and API | Set to the matching policy version only after the notice and basis are approved. |
| `WEBSITE_ANALYTICS_INTERNAL_KEY` | Frontend and API | The same private random secret of at least 32 characters on both services. Use a runtime secret with no public prefix. |
| `WEBSITE_ANALYTICS_RETENTION_DAYS` | API | Aggregate traffic retention from 1 to 90 days. Default 30. |
| `WEBSITE_CONSENT_RETENTION_DAYS` | API | Aggregate consent retention from 1 to 180 days. Default 90. |
| `WEBSITE_VISITOR_POLICY_VERSION` | API | Defaults to `2026-12-visitor-v1`. Change when the Visitor Analytics disclosure materially changes so an older grant cannot collect new events. |
| `WEBSITE_VISITOR_RETENTION_DAYS` | API | Lifetime of new visitor tokens and sessions, from 1 to 90 days. Default 30. |
| `WEBSITE_VISITOR_GEO_KEY` | API and trusted ingress | Optional shared secret of at least 32 characters. Country data stays unavailable without this setting and authenticated ingress country headers. |

Set the optional names at the Compose application level if using Compose or Coolify. The existing frontend-to-API address and `FRONTEND_ORIGIN` must match the actual site setup. The consent endpoints use the site's same-origin API proxy, and the API rejects requests from other origins. Use the current backend cookie security settings and HTTPS in production.

For local traffic checks, the Compose development frontend on `http://localhost:3100` and host frontend on `http://localhost:3000` share the host API by default. Keep `WEBSITE_AGGREGATE_STATS_ENABLED=false`. Opt-in views use a secure browser context such as HTTPS or local loopback.

Enable approximate country only after confirming the applicable notice and legal basis and configuring a trusted ingress. Strip client-supplied `X-Beltus-Country`, `X-Beltus-Geo-Proof`, and any obsolete `X-Beltus-Geo-Key` headers. For `/api/v1/website/events/visitor`, set `X-Beltus-Country` to the trusted two-letter code and `X-Beltus-Geo-Proof` to `<unix-seconds>.<lowercase-hex-HMAC-SHA256>`. Sign the exact text `beltus-visitor-country/v1:<unix-seconds>:<country>` with `WEBSITE_VISITOR_GEO_KEY`. Keep ingress and API clocks synchronized. The API accepts a 60-second clock window. The key stays only at the ingress and API. Omit both headers where collection is unavailable or unapproved. [ICO consent management guidance](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/how-do-we-manage-consent-in-practice/)

Before turning on the server series, document the processing purpose, applicable jurisdictions and lawful basis or exemption, approvals for the retention period, appropriate notice and rights or opt-out mechanism, and any processor obligations. Enable the global collector only if that assessment covers its full audience. The version flag confirms an operator decision and cannot establish a lawful basis itself. Verify any cross-region requirements with the appropriate privacy reviewer. [ICO storage and access guidance](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/) · [India Digital Personal Data Protection Rules](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025)

## Checks

Run `npm run test:frontend`, `npm --prefix backend test`, `npm run lint`, and `npm run build`. Set `WEBSITE_TEST_MONGO_URI` to a disposable loopback replica set to include the HTTP and database integration test. It creates and removes a randomly named test database.

For browser checks, start an isolated frontend and run `node tests/website-consent.browser.cjs`. Set `BELTUS_BROWSER_TEST_URL` for the preview URL. The script uses Playwright Core and accepts `BELTUS_PLAYWRIGHT_MODULE` for an existing installation, `BELTUS_TEST_CHROMIUM` for a Chromium executable, and `BELTUS_TEST_WEBKIT=true` to include a locally installed Playwright WebKit. The browser tests use synthetic responses and never write to Beltus data.

Run `node tests/website-consent.e2e.cjs` for the real browser-to-MongoDB scenarios. Set `BELTUS_E2E_BUILD_DIR` to an isolated Next.js production build and `WEBSITE_TEST_MONGO_URI` to a disposable loopback replica set. The test starts its own frontend and API on ports 3156 and 4156, uses a randomly named test database, and drives real browser consent actions. Its test-only API clock advances inactivity and UTC dates without inserting analytics rows directly.

To verify collection and reporting together, run the updated frontend and API against a disposable replica-set database. In a private browser window, opt in to Analytics and visit a public page. In the admin workspace, open Visitor & Cookie Analytics and select Today. Verify the opt-in count, page and source. Select a past date or switch to Server page requests to inspect the empty state. Withdraw Analytics consent, visit a different public page, and refresh the report to confirm the visit did not add an opt-in count. The open report refreshes every 30 seconds while visible and when the tab becomes visible again.

For the detailed report, click Accept All Cookies or choose Visitor Analytics under Customize Preferences, visit two public pages, and open **Detailed visitor analytics** in the admin dashboard. Check the session, page groups, and consent status. Turn off just Visitor Analytics. Refresh the report and confirm the detailed rows disappear and the aggregate report remains available.
