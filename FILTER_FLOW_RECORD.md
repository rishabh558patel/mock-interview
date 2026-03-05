# Filter flow: Frontend → API → Backend (step-by-step)

## 1. Frontend – data collection (DashboardSummary.jsx)

| Step | What happens |
|------|----------------|
| 1.1 | User types in **Machine ID** input → `machineId` state updates on every keystroke. |
| 1.2 | **Debounce (400 ms):** After user stops typing 400 ms, `machineIdDebounced` is set to current `machineId` (useEffect on `[machineId]`). |
| 1.3 | User selects **Shift** (A/B/C or “All”) → `shift` state updates immediately. |
| 1.4 | User picks **Start date** / **End date** → `startDate`, `endDate` state update. Same **400 ms debounce** → `datesDebounced` gets `{ startDate, endDate }`. |
| 1.5 | When any of `shift`, `datesDebounced.startDate`, `datesDebounced.endDate`, or `machineIdDebounced` changes, the **second useEffect** runs and calls `fetchSummary()`. |

**Params built inside `fetchSummary()`:**

```js
params = {}
if (datesDebounced.startDate) params.startDate = datesDebounced.startDate   // e.g. "2025-01-01"
if (datesDebounced.endDate)   params.endDate   = datesDebounced.endDate     // e.g. "2025-01-31"
if (shift)                   params.shift     = shift                       // "" | "A" | "B" | "C"
if (machineIdDebounced.trim()) params.machineId = machineIdDebounced.trim() // e.g. "M-0" or "M-001"
```

- Empty string or only spaces → that key is **not** added (so “no filter” for that field).

---

## 2. Frontend – API layer (api.js)

| Step | What happens |
|------|----------------|
| 2.1 | `getSummary(params, options)` is called with the `params` object from step 1. |
| 2.2 | **Cache check:** If the same `params` (JSON stringified) was requested in the last 30 seconds, cached `data` is returned and **no HTTP request** is made. |
| 2.3 | **URL built:** `URLSearchParams` is filled only for **truthy** values: `params.startDate`, `params.endDate`, `params.shift`, `params.machineId`. |
| 2.4 | **Request:** `GET /api/production/summary?startDate=...&endDate=...&shift=...&machineId=...` with header `Authorization: Bearer <token>`. |

**Example URL:**  
`/api/production/summary?machineId=M-0&shift=A&startDate=2025-01-01&endDate=2025-01-31`

- If a filter is missing or empty in `params`, it is **not** in the query string.

---

## 3. Backend – Express (server.js → productionRoutes.js)

| Step | What happens |
|------|----------------|
| 3.1 | Request hits `GET /api/production/summary`. |
| 3.2 | **Auth middleware** checks JWT; **requireRoles('admin', 'supervisor')** ensures only admin/supervisor can access. |
| 3.3 | `productionController.getSummary(req, res)` is called. **Query string** is in `req.query` (Express parses it). |

**Example `req.query`:**  
`{ startDate: "2025-01-01", endDate: "2025-01-31", shift: "A", machineId: "M-0" }`  
(Values are always **strings** or **undefined** if not sent.)

---

## 4. Backend – controller (productionController.js getSummary)

| Step | What happens |
|------|----------------|
| 4.1 | **Read query:** `const { startDate, endDate, machineId, shift } = req.query;` |
| 4.2 | **Validation:** Length limits (e.g. machineId ≤ 100 chars), date parsing, start ≤ end, shift in [A,B,C]. On error → **400** and no DB query. |
| 4.3 | **Date filter:** If `startDate` and/or `endDate` are valid: `match.timestamp.$gte` = start of that day (UTC 00:00:00.000), `match.timestamp.$lte` = end of that day (UTC 23:59:59.999). If only one is set, only that bound is applied. |
| 4.4 | **Machine ID filter:** If `machineId != null && machineId !== ''`: prefix = `String(machineId).trim().slice(0, 100)`, special regex chars escaped, then `match.machineId = { $regex: '^' + escaped, $options: 'i' }` (prefix match, case-insensitive). |
| 4.5 | **Shift filter:** If `shift` is non-empty: `match.shift = String(shift).toUpperCase()` (exact A/B/C). |
| 4.6 | **Aggregation:** `Production.aggregate([ { $match: match }, { $facet: { total, byMachine, byShift } } ])`. All conditions in `match` are ANDed. |
| 4.7 | **Response:** JSON with `totalProduction`, `byMachine`, `byShift`, `appliedFilters`. |

**Important:** If `machineId` is sent as only spaces, the backend currently still adds `match.machineId` with a regex built from the trimmed value (empty string). The regex `^` matches every document, so the filter does nothing and can look like “search not working” if you expected “no match”.

---

## 5. What “search” is doing (machineId)

- **Frontend:** Sends `machineId` only when `machineIdDebounced.trim()` is non-empty.
- **Backend:** Uses **prefix match** (and case-insensitive): e.g. `"M-0"` matches `"M-001"`, `"M-002"`, `"M-010"`, `"M-020"`. It does **not** require an exact ID unless the user types the full ID.
- **Backend bug:** If `machineId` is present but trims to empty (e.g. spaces only), the code still adds `match.machineId` with regex `^`, matching everything. So the filter is effectively ignored.

---

## 6. Fix applied

- **Backend (productionController.js):** `machineId` is added to `match` only when `String(machineId).trim()` is non-empty. So when the param is missing or only whitespace, no `machineId` condition is applied (result: “all machines”), and we never build a `^`-only regex that would match every document.
