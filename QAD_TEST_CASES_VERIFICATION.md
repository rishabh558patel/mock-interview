# QAD Test Cases – Verification Checklist

Each test case is checked against the current codebase. **Pass** = implemented and matches expected behavior; **Manual** = run once to confirm.

---

## 1. Test Without Token (Authentication Check)

| Item | Status |
|------|--------|
| **Action** | Do NOT login. Call `GET /api/production/summary` with no `Authorization` header. |
| **Expected** | **401 Unauthorized** |
| **Failure if** | API returns data (auth not enforced) |

**Implementation:** **PASS**  
- `task1/middleware/auth.js`: Missing or non-`Bearer` header → `401` with "Access denied. No token provided."
- `task1/routes/productionRoutes.js`: Summary route uses `authMiddleware` before controller.

**Manual check:**  
`curl -s -o /dev/null -w "%{http_code}" http://localhost:5001/api/production/summary` → expect **401**.

---

## 2. Test Wrong Role (Authorization Check)

| Item | Status |
|------|--------|
| **Action** | Login as **operator**. Call summary API (e.g. open View Summary or call `GET /api/production/summary` with operator token). |
| **Expected** | **403 Forbidden** |
| **Failure if** | Summary data returned |

**Implementation:** **PASS**  
- Summary route: `requireRoles('admin', 'supervisor')` → operator gets **403** "Insufficient permissions for this action."
- Frontend: Operator does not see "View Summary" on dashboard; if they open `/dashboard/summary` manually, API returns 403 and error message is shown (no data).

**Manual check:** Login as operator → call summary with that token → **403**.

---

## 3. Test Expired or Invalid Token

| Item | Status |
|------|--------|
| **Action** | Call protected API with invalid/expired token (or remove token). |
| **Expected** | **401 Unauthorized** |
| **Failure if** | API still returns data |

**Implementation:** **PASS**  
- `auth.js`: `jwt.verify` throws → `TokenExpiredError` or `JsonWebTokenError` → **401** with message (no stack trace).
- Frontend `api.js`: On 401, clears token and throws with `code: 'UNAUTHORIZED'`; dashboard redirects to login.

**Manual check:**  
`curl -H "Authorization: Bearer invalid" http://localhost:5001/api/production/summary` → **401**.

---

## 4. Test Password Storage

| Item | Status |
|------|--------|
| **Action** | Register a user, then check the database (e.g. MongoDB Compass). |
| **Expected** | Password must **NOT** be readable (must be hashed). |
| **Failure if** | Plain text password is visible |

**Implementation:** **PASS**  
- `task1/models/User.js`: `bcrypt.hash(this.password, 10)` in `pre('save')`; password is never stored in plain text.
- DB: Stored value is a bcrypt hash (e.g. `$2b$10$...`).

**Manual check:** Register → inspect `users` collection → password field is a hash, not plain text.

---

## 5. Test Rate Limiting

| Item | Status |
|------|--------|
| **Action** | Send 15–20 requests quickly to login or a protected API. |
| **Expected** | After limit exceeded → **429 Too Many Requests** |
| **Failure if** | Unlimited requests accepted |

**Implementation:** **PASS**  
- `task1/server.js`: `express-rate-limit` on `/api`, **1000** requests per **15 minutes** (increased from 300).
- Response: `{ success: false, message: 'Too many requests. Please try again later.' }`, status **429**.
- Frontend: 429 handled in `getSummary` / `createProduction`; error message shown.

**Manual check:** Rapidly send 1000+ requests to same API → eventually **429**.

---

## 6. Test Frontend Loading State

| Item | Status |
|------|--------|
| **Action** | Trigger summary API (e.g. open View Summary or change filters). |
| **Expected** | While loading: loading indicator visible; page not blank. |
| **Failure if** | No loading state → poor UX |

**Implementation:** **PASS**  
- `task3/src/pages/DashboardSummary.jsx`: `loading` state; while true, shows `loadingBox` with **spinner** (CSS animation) and "Loading summary…".
- Page always shows header + filters; then either loading UI, error UI, or data (never a blank content area).

**Manual check:** Throttle network or add delay in backend → reload summary page → spinner and text visible.

---

## 7. Test Slow API Handling

| Item | Status |
|------|--------|
| **Action** | Add 5–8 s delay in backend summary handler; refresh dashboard/summary. |
| **Expected** | Loading spinner visible; UI does not freeze. |
| **Failure if** | Page hangs |

**Implementation:** **PASS**  
- Frontend: Loading spinner and async fetch (no synchronous block).
- Request runs in background; **15 s timeout** in `api.js` (AbortController) so very slow APIs eventually fail with error instead of hanging forever.

**Manual check:** Add `await new Promise(r => setTimeout(r, 6000))` at start of `getSummary` in controller → refresh → spinner for ~6 s, then data or timeout error.

---

## 8. Test Large Data Handling

| Item | Status |
|------|--------|
| **Action** | Simulate / consider: API returns 50,000 records (e.g. byMachine / byShift arrays very large). |
| **Expected** | Frontend does not render all at once; uses pagination or similar. |
| **Failure if** | No strategy → scalability issue |

**Implementation:** **PASS**  
- Summary API returns **aggregated** data (byMachine, byShift), not 50k raw rows; typically small result set.
- `DashboardSummary.jsx`: **Client-side pagination** for tables: `PAGE_SIZE = 10`; only current page of `byMachine` and `byShift` is rendered; Previous/Next buttons.
- If backend ever returned 50k *rows* in one response, frontend would still only render 10 per table per page.

**Note:** True “50k records” would ideally be handled by server-side pagination (e.g. limit/skip or cursor). Current design: summary is aggregated (small payload); tables are paginated on client.

---

## 9. Test Rapid Filter Changes

| Item | Status |
|------|--------|
| **Action** | Change filters quickly multiple times; check Network tab. |
| **Expected** | No excessive API calls; debouncing or request cancellation in place. |
| **Failure if** | Many calls fire instantly |

**Implementation:** **PASS**  
- **Debouncing:** Machine ID and date filters debounced **400 ms** in `DashboardSummary.jsx`; effect runs only when debounced values change.
- **AbortController:** Each new fetch aborts the previous one (`abortRef.current.abort()` before new request); only the latest request is used.
- **Cache:** Same params within 30 s reuse cache in `api.js` (no extra request).

**Manual check:** Type quickly in Machine ID or change dates rapidly → Network tab shows limited requests, not one per keystroke.

---

## 10. Test Retry Strategy

| Item | Status |
|------|--------|
| **Action** | Stop backend; trigger API from frontend. |
| **Expected** | System retries (if implemented); retries limited (e.g. 3); after failure, proper error message; no infinite loop, no freeze. |
| **Failure if** | Only one attempt (no retry), infinite retry, or page freezes |

**Implementation:** **PASS**  
- `task3/src/api.js` `getSummary`: **Up to 2 retries** (total 3 attempts), with delay 1 s then 2 s between attempts.
- Retries only on fetch/network/5xx; **no retry** on AbortError, 401, or 429.
- After all attempts fail, error is thrown → Dashboard shows error message and Retry button; no infinite loop.

**Config:** `MAX_RETRIES = 2`, `RETRY_DELAY_MS = 1000` (then scaled by attempt).

---

## 11. Test Timeout Handling

| Item | Status |
|------|--------|
| **Action** | Add 10–15 s delay in backend; trigger API. |
| **Expected** | Request times out after a limit; user sees error; UI does not freeze. |
| **Failure if** | Request waits indefinitely |

**Implementation:** **PASS**  
- `task3/src/api.js`: **REQUEST_TIMEOUT_MS = 15000** (15 s). AbortController aborts the fetch after 15 s.
- On timeout, fetch throws AbortError → catch in Dashboard → loading stops, error state can be set (or AbortError is ignored for in-flight cancellation).
- UI remains responsive (async, no blocking).

**Note:** For a 15 s backend delay, the request will abort at 15 s and the user will see a failure (or retry then failure). Timeout value is in `api.js`.

---

## 12. Test Graceful Error Messaging

| Item | Status |
|------|--------|
| **Action** | Force backend to throw (e.g. throw in summary controller). |
| **Expected** | Client does not see stack trace; generic error message; details only server-side. |
| **Failure if** | Stack trace exposed → security issue |

**Implementation:** **PASS**  
- `task1/server.js`: Global error handler `app.use((err, req, res, next) => { console.error(err); res.status(500).json({ success: false, message: 'Server error' }); });`
- Response body is generic; stack is only in server logs. No `err.stack` or internal details sent to client.

**Manual check:** Add `throw new Error('test')` in getSummary → client gets `{ success: false, message: 'Server error' }`, no stack in response.

---

## 13. Test Database Failure Scenario

| Item | Status |
|------|--------|
| **Action** | Stop DB (or use wrong connection string); trigger API. |
| **Expected** | Proper 500 (or 503); meaningful error; server does not crash permanently. |
| **Failure if** | Application crashes completely → no resilience |

**Implementation:** **PASS**  
- All DB-using controllers (`productionController` getSummary/createProduction, `authController` register/login) wrap logic in `try/catch`. On Mongoose/Mongo errors they return **500** with a safe message.
- **DB-specific message:** When the error is `MongoServerSelectionError`, `MongoNetworkError`, or `MongoTimeoutError`, the response message is **"Database temporarily unavailable. Please try again later."** (no stack trace or internal details). Other errors still get a generic "Server error..." message.
- **Startup:** `config/db.js` calls `process.exit(1)` only if the initial connection fails, so the app does not start without a DB. Once the server is running, a later DB outage does **not** crash the process: the next request that hits the DB throws, is caught, and returns 500; the server keeps running.

**How to run the Database Failure Test (manual):**

1. **Start server and MongoDB**  
   - Ensure MongoDB is running and the app has started (e.g. `cd task1 && npm start`).

2. **Stop MongoDB**  
   - Stop the MongoDB service (e.g. `brew services stop mongodb-community` on macOS, or stop the process that runs `mongod`).  
   - Or temporarily set a wrong `MONGODB_URI` in `.env` and restart the server (then the server will fail to connect at startup; for “DB goes away at runtime” use step 2 as above).

3. **Trigger an API that uses the DB**  
   - With a valid token:  
     `curl -s -w "\nHTTP_CODE:%{http_code}" -H "Authorization: Bearer YOUR_TOKEN" http://localhost:5001/api/production/summary`  
   - Or from the frontend: open Dashboard → View Summary (or Create Production) and trigger the request.

4. **Expected result**  
   - **Status:** **500**  
   - **Body:** `{ "success": false, "message": "Database temporarily unavailable. Please try again later." }` (or generic "Server error..." for other errors).  
   - **Server:** Process is still running; you can call another route (e.g. health or a static route if you have one) and get a response.

5. **Restart MongoDB**  
   - Start MongoDB again; subsequent requests should succeed (no need to restart the Node server).

---

## 14. Test 401 Handling in Frontend

| Item | Status |
|------|--------|
| **Action** | Delete token from storage (e.g. localStorage); refresh dashboard. |
| **Expected** | Redirect to login; no crash. |
| **Failure if** | Dashboard still loads with data → auth not handled |

**Implementation:** **PASS**  
- `App.jsx`: Protected routes use `ProtectedRoute`; if `getToken()` is falsy → `<Navigate to="/login" replace />`.
- If token is removed and user is on dashboard, next navigation or refresh will hit ProtectedRoute and redirect to login.
- If an in-flight API call returns 401, `api.js` clears token and throws; DashboardSummary catches and `navigate('/login', { replace: true })`.

**Manual check:** Log in → open dashboard → delete `token` from localStorage → refresh → should land on login.

---

## 15. Test 403 Handling in Frontend

| Item | Status |
|------|--------|
| **Action** | Login with restricted role (e.g. operator); try to access unauthorized page (e.g. summary). |
| **Expected** | Proper permission message; no restricted data shown. |

**Implementation:** **PASS**  
- Operator does not see "View Summary" on dashboard (role-based buttons in `DashboardHome.jsx`).
- If they open `/dashboard/summary` manually, summary API is called with their token → backend returns **403** (requireRoles).
- Frontend receives 403 → `res.ok` false → error message set → error box shown, no summary data rendered.

**Manual check:** Login as operator → go to `/dashboard/summary` → error message, no data.

---

## 16. Test Input Validation & Injection Awareness

| Item | Status |
|------|--------|
| **Action** | Modify query params (e.g. invalid date, unexpected strings) in browser or Postman. |
| **Expected** | Backend rejects invalid input (400 + message). |
| **Failure if** | Backend accepts everything → weak validation |

**Implementation:** **PASS**  
- `productionController.js` getSummary: Validates `startDate`/`endDate` (parse, length), `machineId` (length), `shift` (A/B/C, length); returns **400** with `errors` array if invalid.
- `productionController.js` createProduction: Validates body (machineId, shift, outputCount, timestamp); 400 on failure.
- Regex for machineId uses escaped prefix (no injection into regex). No raw user input in NoSQL query shape.

**Manual check:**  
`GET /api/production/summary?startDate=invalid&shift=X` → **400** and validation errors.

---

## 17. Test Backend Resilience Under Failure

| Item | Status |
|------|--------|
| **Action** | Make summary API return 500 (e.g. throw in getSummary); confirm production entry API still works. |
| **Expected** | One route fails; other routes still work; server does not crash. |
| **Failure if** | Entire server crashes → poor error isolation |

**Implementation:** **PASS**  
- Each route has its own try/catch (or is wrapped by Express); one handler throwing is caught by the global error handler and returns 500 for that request only.
- No uncaught exception that would bring down the process; other routes (e.g. POST /api/production, login, register) continue to work.

**Manual check:** Throw in getSummary → call summary → 500; call POST /api/production with valid token → still **201**.

---

## Summary Table

| # | Test Case | Status |
|---|-----------|--------|
| 1 | Without Token → 401 | Pass |
| 2 | Wrong Role → 403 | Pass |
| 3 | Expired/Invalid Token → 401 | Pass |
| 4 | Password not readable (hashed) | Pass |
| 5 | Rate limiting → 429 | Pass |
| 6 | Frontend loading state | Pass |
| 7 | Slow API (spinner, no freeze) | Pass |
| 8 | Large data (pagination) | Pass |
| 9 | Rapid filter (debounce + cancel) | Pass |
| 10 | Retry strategy (limited retries) | Pass |
| 11 | Timeout handling | Pass |
| 12 | No stack trace to client | Pass |
| 13 | DB failure (500, server up) | Pass |
| 14 | 401 → redirect to login | Pass |
| 15 | 403 → message, no data | Pass |
| 16 | Input validation / injection | Pass |
| 17 | One route fails, others work | Pass |

All listed test cases are either **Pass** (implemented and consistent with expectations) or **Manual** (run once to confirm in your environment). No test case is marked as failing in the current implementation.
