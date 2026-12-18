# Beltus attendance

Open **My Attendance** in the Employee Portal or **Attendance Management** in the Admin Portal. Both use the existing `/portal` page. The backend checks the active employee account and saved department. Employee check-in and check-out are available only to **Sales and Marketing**. Super Admins and Admins with `employees.manage` can manage attendance. Grant `attendance.manage` through the existing Role permission model to authorize an HR role.

## Employee and administrator workflow

- Employees acknowledge camera and location use for each attendance action. They capture a fresh frame, review the GPS position and accuracy, then confirm. The server timestamps each action and calculates work duration. An overnight shift belongs to the business day it started on.
- Employees can review their monthly calendar and history, export PDF or CSV reports, and request leave or an attendance exception. Approved exceptions provide an alternative for employees who cannot use a camera or GPS.
- Administrators can view daily, weekly, and monthly reports, filter records by employee, department, range, or status, and export CSV or Excel. Authorized staff can review recorded coordinates, open an OpenStreetMap link, review requests, and correct timestamps with a reason recorded in the audit trail.
- Attendance Management updates its missing checkout count, pending requests, and repeated rejected submission count while open. The exception and audit views show reviewed decisions. The repeated-failure count uses Redis and covers server validation failures in the current clock hour. Camera and GPS failures that happen entirely on the device are handled in the employee interface.

## Storage and privacy

| MongoDB collection | Purpose and indexes |
| --- | --- |
| `attendance_records` | Unique employee account and attendance day, one open record per employee, and indexes for date and check-in history. A record retains the schedule and timezone used for its calculation. |
| `attendance_locations` | Unique record and action, with a TTL index on the expiration date. Reports exclude expired coordinates immediately. |
| `attendance_settings` | Workspace policy and per-employee write serialization using the existing MongoDB primary key. |
| `attendance_exceptions` | One pending request per employee, date, and type, with status and history indexes. |
| `attendance_audit_logs` | Correction, review, and policy history indexed by employee and timestamp. The application exposes a read-only audit API. |

The default policy uses Asia/Kolkata, Monday through Saturday, and a 10:30 to 19:00 shift. Review and adjust the policy before rollout. Precise coordinates expire after 30 days by default. Changing the retention setting applies to subsequent captures. Establish a retention period for attendance records, requests, and audit logs separately.

The pinned MediaPipe detector and model load from the Beltus frontend. The browser processes the image and discards it. Beltus stores no photo, face template, or raw IP in attendance records. GPS is requested for the action only. Map requests load after a manager opens the map. The backend matches GPS to a nearby named road using a bundled map of central Kolkata. This lookup runs locally. When a private address service is configured, the backend tries that service first with rounded coordinates and falls back to the bundled map if necessary. The lookup sends no employee identifiers, photos, or browser IPs. Saved location names expire along with their GPS positions.

The server verifies signed five-minute capture challenges, validates action, location and freshness, derives the employee from the authenticated session, and enforces duplicate protection with MongoDB transactions and unique indexes. The detection result and GPS coordinates are browser-reported and cannot establish identity, liveness, or physical presence. Administrative corrections can remove the old coordinates associated with a replaced timestamp. Attendance has no automatic payroll consequences.

Historical administrative reports follow the current eligible roster. Recorded shifts retain their original policy snapshot. Dates with no recorded shift use the current workspace schedule.

The bundled road data covers 22.52–22.63° N and 88.30–88.43° E. Its source, snapshot date, and license are in `backend/src/data/kolkata-attendance-roads.json`. The map returns a nearby street when GPS accuracy and distance support a match. Map data © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright).

## API

All paths below are under `/api/v1/attendance`.

| Method and path | Purpose |
| --- | --- |
| GET `/access` | Portal capabilities |
| GET `/me`, `/me/export` | Own monthly history, summary, and PDF or CSV |
| POST `/me/capture`, `/me/check-in`, `/me/check-out` | Issue capture challenge and record attendance |
| POST `/me/location-preview` | Look up an approximate address from GPS during an authorized capture review |
| POST `/me/records/:id/location`, `/admin/records/:id/location` | Look up the address for a saved, unexpired location |
| POST `/me/exceptions` | Request a correction or leave |
| GET `/admin/overview`, `/admin/records`, `/admin/employee/:id` | Summary, filtered reports, and employee month |
| GET `/admin/export` | CSV or data used by the portal's Excel download |
| GET and PUT `/admin/settings` | Read or update attendance policy |
| GET `/admin/exceptions`, `/admin/audit` | Pending requests and audit history |
| POST `/admin/corrections` | Correct timestamps or approve or reject a request |
| DELETE `/admin/records/:id` | Delete an attendance session and its saved locations and record the action in the audit log. Requires an authorized Admin or Super Admin. |

After a deletion, the employee can check in again for that business day with a fresh capture. My Attendance refreshes on window focus and every 30 seconds while open.

## Local setup and Coolify

1. Use the existing backend `MONGODB_URI`, `REDIS_URL`, and JWT configuration. MongoDB must support transactions through a replica set or Atlas. The bundled central Kolkata map works without an API key. For wider address coverage, set `ATTENDANCE_REVERSE_GEOCODER_URL` to the full `/reverse` URL of a private Nominatim-compatible service the backend can reach. Use the existing backend environment configuration for localhost, Docker, or Coolify. Restart the backend after setting the URL. New check-ins and check-outs look up the address automatically. For existing records with saved coordinates, use **Look up address**. GPS capture still works when there is no nearby mapped street or the position is outside coverage.
2. Keep `NEXT_PUBLIC_CRM_API_URL=/api/v1` and set `CRM_API_INTERNAL_URL` to the existing private backend origin. Coolify must serve the public frontend over HTTPS and allow the site's camera and geolocation permissions. Keep MongoDB and Redis private.
3. When deployment is authorized, deploy the backend and then the frontend from the same revision through their existing Coolify applications. The backend creates attendance indexes idempotently on attendance writes. The standalone frontend build includes the MediaPipe runtime assets and Docker copies the model from `public`.
4. Verify on staging with an eligible employee, an employee in another department, and an authorized administrator. Exercise check-in and check-out on physical Android and iPhone devices, review a permission-denied request, and download the reports before enabling production use.

The included MongoDB attendance tests can be run with `ATTENDANCE_TEST_MONGO_URI` and `ATTENDANCE_TEST_REDIS_URL` pointing to disposable loopback services. Use `node --test backend/tests/attendance.test.js` from the repository root. Browser unit tests run through `npm run test:frontend`.

## Implementation files

| Area | Files |
| --- | --- |
| Portal | `components/portal/PortalDashboard.jsx`, `components/portal/EmployeeAttendance.jsx`, `components/portal/AttendanceManagement.jsx`, `app/globals.css` |
| API and data | `backend/src/app.js`, `backend/src/routes/attendance.routes.js`, `backend/src/services/attendance.service.js`, `backend/src/services/attendance-policy.js`, `backend/src/models/attendance.model.js` |
| Browser detector | `lib/attendance-browser.mjs`, `app/api/attendance-vision/[asset]/route.js`, `public/attendance/blaze-face-short-range-v1.tflite` |
| Build and dependencies | `next.config.mjs`, `package.json`, `package-lock.json` |
| Tests | `backend/tests/attendance.test.js`, `tests/attendance-browser.test.mjs` |

## Verification

- Backend suite passed 37 tests with 8 opt-in integration tests skipped by default. The attendance suite was also run separately against disposable MongoDB and Redis and passed both tests, including its API integration.
- Frontend unit suite passed 11 tests. Headless Chrome checked the admin and employee attendance screens at nine widths from 320px to 1920px. It also exercised camera denial and the real detector on a blank camera stream, using the standalone runtime and bundled model.
- ESLint completed with zero errors and 10 existing image warnings. Standalone production build passed with Webpack. The default Turbopack build was blocked by the workspace sandbox's port restrictions. Both base and dev-overlay Docker Compose configurations validated.
- Physical Android and iPhone camera and GPS behavior still needs verification. Alerts are available in the dashboard. Push and email alerts are outside the implemented workflow.
