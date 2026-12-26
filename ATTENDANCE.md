# Beltus attendance

Open **My Attendance** in the Employee Portal or **Attendance Management** in the Admin Portal. Both use the existing `/portal` page. The backend checks the active employee account and saved department. Employee check-in and check-out are available only to **Sales and Marketing**. Super Admins and Admins with `employees.manage` can manage attendance. Grant `attendance.manage` through the existing Role permission model to authorize an HR role.

## Employee and administrator workflow

- Employees acknowledge camera and location use for each attendance action. **Start login** opens the camera. After face detection, the employee sees the photo, nearest available street or place, coordinates and accuracy. **Log in** stays disabled until the server returns a named location. GPS expires after two minutes. Refreshing GPS clears the previous approval. If no place is available, retry GPS or request review where enabled. **Logout** checks a fresh frame locally and saves the logout details. The server timestamps each action and calculates work duration. An overnight shift belongs to the business day it started on.
- Select a login thumbnail in My Attendance or Attendance Management to see the full photo and original login time. Older records and sessions created through an approved exception have no photo. The admin records list refreshes every 30 seconds while visible.
- Employees can review their monthly calendar and history, export PDF or CSV reports, and request leave or an attendance exception. Approved exceptions provide an alternative for employees who cannot use a camera or GPS.
- Administrators can view daily, weekly, and monthly reports, filter records by employee, department, range, or status, and export CSV or Excel. Authorized staff can review recorded coordinates, open an OpenStreetMap link, review requests, and correct timestamps with a reason recorded in the audit trail.
- Attendance Management updates its missing checkout count, pending requests, and repeated rejected submission count while open. The exception and audit views show reviewed decisions. The repeated-failure count uses Redis and covers server validation failures in the current clock hour. Camera and GPS failures that happen entirely on the device are handled in the employee interface.

## Storage and privacy

| MongoDB collection | Purpose and indexes |
| --- | --- |
| `attendance_records` | Unique employee account and attendance day, one open record per employee, and indexes for date and check-in history. Records retain the schedule and timezone. Camera logins store references to the authenticated Cloudinary JPEG and thumbnail, along with the original login timestamp. |
| `attendance_locations` | Unique record and action, with a TTL index on the expiration date. Reports exclude expired coordinates immediately. |
| `attendance_settings` | Workspace policy and per-employee write serialization using the existing MongoDB primary key. |
| `attendance_exceptions` | One pending request per employee, date, and type, with status and history indexes. |
| `attendance_audit_logs` | Correction, review, and policy history indexed by employee and timestamp. The application exposes a read-only audit API. |

The default policy uses Asia/Kolkata, Monday through Saturday, and a 10:30 to 19:00 shift. Review and adjust the policy before rollout. Precise coordinates expire after 30 days by default. Changing the retention setting applies to subsequent captures. Establish a retention period for attendance records, requests, and audit logs separately.

The pinned MediaPipe detector and model load from the Beltus frontend. The browser checks one face in the 720 × 720 center crop shown in the camera preview. Only the confirmed login sends a JPEG. The API validates the image dimensions, re-encodes it without device metadata, and creates a 160 × 160 thumbnail. The employee and authorized attendance managers can request these images through private, uncached endpoints. Photo bytes are excluded from reports, exports, address lookups, and audit logs. No face template or raw IP is stored in attendance records.

Photos stay linked to the attendance record independently of GPS expiry. Corrections preserve the original photo and its timestamp. Deleting the attendance record or employee account removes both images. Logout frames are discarded on the device.

GPS is requested for the action only. Map requests load after a manager opens the map. The employee’s API request resolves the location independently of any admin session. The backend first tries the optional private address service with rounded coordinates, then searches the bundled central Kolkata roads. If no street matches, it uses a local GeoNames index to find the nearest mapped place within 25 km. The distance is from the GPS fix to the mapped point. GPS accuracy is displayed separately. The place label is approximate. The lookup sends no employee identifiers, photos, or browser IPs. Saved location names expire along with their GPS positions.

The server verifies signed five-minute capture challenges, validates action, location and freshness, derives the employee from the authenticated session, and enforces duplicate protection with MongoDB transactions and unique indexes. The detection result and GPS coordinates are browser-reported and cannot establish identity, liveness, or physical presence. Administrative corrections can remove the old coordinates associated with a replaced timestamp. Attendance has no automatic payroll consequences.

Historical administrative reports follow the current eligible roster. Recorded shifts retain their original policy snapshot. Dates with no recorded shift use the current workspace schedule.

The bundled road data covers 22.52–22.63° N and 88.30–88.43° E. Its source, snapshot date, and license are in `backend/src/data/kolkata-attendance-roads.json`. The map returns a nearby street when GPS accuracy and distance support a match. Map data © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright).

### Offline place names

The compressed backend index at `backend/src/data/attendance-places.jsonl.gz` includes 176,505 places from [GeoNames](https://www.geonames.org/export/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The December 26, 2026 snapshot combines the worldwide cities1000 extract with additional populated places in West Bengal, filters duplicate and former settlements, adds region labels and groups records by latitude. No coordinates are sent to GeoNames.

To refresh the index, download [cities1000.zip](https://download.geonames.org/export/dump/cities1000.zip), [IN.zip](https://download.geonames.org/export/dump/IN.zip) and [admin1CodesASCII.txt](https://download.geonames.org/export/dump/admin1CodesASCII.txt) into one folder. Run `python3 backend/src/scripts/build-attendance-places.py /path/to/folder` and include the resulting index in the backend build.

## API

All paths below are under `/api/v1/attendance`.

| Method and path | Purpose |
| --- | --- |
| GET `/access` | Portal capabilities |
| GET `/me`, `/me/export` | Own monthly history, summary, and PDF or CSV |
| POST `/me/capture`, `/me/check-in`, `/me/check-out` | Issue capture challenge and record attendance. Only `/me/check-in` requires a base64 JPEG in `photo` without a data URL prefix. |
| GET `/me/records/:id/photo`, `/admin/records/:id/photo` | Read a login JPEG. Add `?size=thumbnail` for the smaller preview. |
| POST `/me/location-preview` | Return a place name and a signed `reviewToken` for login, or an optional place for logout |
| POST `/me/records/:id/location`, `/admin/records/:id/location` | Look up the address for a saved, unexpired location |
| POST `/me/exceptions` | Request a correction or leave |
| GET `/admin/overview`, `/admin/records`, `/admin/employee/:id` | Summary, filtered reports, and employee month |
| GET `/admin/export` | CSV or data used by the portal's Excel download |
| GET and PUT `/admin/settings` | Read or update attendance policy |
| GET `/admin/exceptions`, `/admin/audit` | Pending requests and audit history |
| POST `/admin/corrections` | Correct timestamps or approve or reject a request |
| DELETE `/admin/records/:id` | Delete an attendance session, photo, and saved locations and record the action in the audit log. Requires an authorized Admin or Super Admin. |

For login, send the original capture token, action, notice version, face detection result and fresh GPS fix to `/me/location-preview`. Only the returned `reviewToken` can be used as `token` for `/me/check-in`. The server checks the employee, action, original five-minute expiry, coordinates, accuracy and timestamp before storing the photo and the reviewed location. Neither capture token is saved in refresh drafts. A login without a matching preview returns HTTP 422. Logout keeps its original capture token.

After a deletion, the employee can check in again for that business day with a fresh capture. My Attendance refreshes on window focus and every 30 seconds while open.

## Local setup and Coolify

1. Configure authenticated Cloudinary storage on the backend and workers. See the [private file rollout](README.md#private-file-rollout). Use the existing backend `MONGODB_URI`, `REDIS_URL`, and JWT configuration. MongoDB must support transactions through a replica set or Atlas. The bundled central Kolkata map works without an API key. For wider address coverage, set `ATTENDANCE_REVERSE_GEOCODER_URL` to the full `/reverse` URL of a private Nominatim-compatible service the backend can reach. Use the existing backend environment configuration for localhost, Docker, or Coolify. Restart the backend after setting the URL. New check-ins and check-outs look up the address automatically. For existing records with saved coordinates, use **Look up address**. Without a street match or nearby mapped place, login remains blocked. Logout still requires a valid GPS fix.
2. Keep `NEXT_PUBLIC_CRM_API_URL=/api/v1` and set `CRM_API_INTERNAL_URL` to the existing private backend origin. Coolify must serve the public frontend over HTTPS and allow the site's camera and geolocation permissions. Keep MongoDB and Redis private.
3. When deployment is authorized, deploy the backend and then the frontend from the same revision through their existing Coolify applications. Older clients must reload to use the new login preview contract. The backend creates attendance indexes idempotently on attendance writes. The standalone frontend build includes the MediaPipe runtime assets and Docker copies the model from `public`.
4. Verify on staging with an eligible employee, an employee in another department, and an authorized administrator. Exercise check-in and check-out on physical Android and iPhone devices, review a permission-denied request, and download the reports before enabling production use.

The included MongoDB attendance tests can be run with `ATTENDANCE_TEST_MONGO_URI` and `ATTENDANCE_TEST_REDIS_URL` pointing to disposable loopback services. Use `node --test backend/tests/attendance.test.js` from the repository root. Browser unit tests run through `npm run test:frontend`.

## Implementation files

| Area | Files |
| --- | --- |
| Portal | `components/portal/PortalDashboard.jsx`, `components/portal/EmployeeAttendance.jsx`, `components/portal/AttendanceManagement.jsx`, `components/portal/AttendanceShared.jsx`, `app/attendance.css` |
| API and data | `backend/src/app.js`, `backend/src/routes/attendance.routes.js`, `backend/src/services/attendance.service.js`, `backend/src/services/attendance-policy.js`, `backend/src/models/attendance.model.js` |
| Browser detector | `lib/attendance-browser.mjs`, `app/api/attendance-vision/[asset]/route.js`, `public/attendance/blaze-face-short-range-v1.tflite` |
| Build and dependencies | `next.config.mjs`, `package.json`, `package-lock.json` |
| Tests | `backend/tests/attendance.test.js`, `tests/attendance-browser.test.mjs`, `tests/attendance.browser.cjs` |

## Verification

- Use the isolated attendance API suite to check the preview requirement, private photo storage, address fallback, duplicate prevention, reports, corrections and deletion.
- Run `node tests/attendance.browser.cjs` with the same Playwright and Chrome environment variables as the portal navigation tests. It uses simulated location, an existing sample avatar for the camera stream, the bundled face detector and intercepted API calls.
- Verify real camera and location permissions on physical Android and iPhone devices before rollout.
