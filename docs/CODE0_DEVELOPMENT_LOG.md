# Code0 Development Experience & Assessment Verification Log

This document records the assessment-specific engineering work performed on **ShopManager** for the Frigga Cloud Software Developer Intern practical assessment.

## Scope & Attribution

To maintain full transparency, work in this repository is divided into three distinct layers:

1. **Original ShopManager Application (Pre-Assessment Baseline):** All commits through `25d2d13f06aaf8f9369af687ad7c56e860a10ed1` (`main`), representing the original MERN inventory, billing, customer, and supplier management application.
2. **Code0-Assisted Assessment Implementation:** All application code, test suite, configuration, and initial documentation changes completed via the **Code0 VS Code extension (OpenAI Codex)** under work item `6b27d39d9fdaa47ee653515f` on branch `code0/c-users-yash-code0-plans-shopmanager-frigga-assessment` (tasks `86739ba3`, `a3f79580`, `0df8d327`, `17d288e4`, `4f85bb90`).
3. **Antigravity-Assisted Final Review & Submission Preparation:** Independent code review, secret/hygiene audit (`.gitignore` exclusion of `.code0/`), execution of the previously blocked MongoDB replica-set integration tests on the local machine, restructuring of `readme.md` and this log for submission, and Git commit organization. **No Antigravity review work is attributed to Code0.**

---

## Activity 1: Codebase Understanding & Architecture Analysis

- **Problem / Development Objective:**
  Understand the existing ShopManager MERN architecture, identify defects preventing reliable multi-tenant operation and automated testing, and decouple the Express application from database startup and port binding so HTTP routes could be tested in isolation.
- **How Code0 Assisted (Task `86739ba3`):**
  Audited `backend/server.js`, `backend/controllers/dbController.js`, routes, models, and frontend API usage (`StoreContext.jsx`), then refactored startup wiring to separate `backend/app.js` from `backend/server.js`.
- **Technical Implementation Decisions:**
  - Extracted Express app setup (middleware, routes, `/health` readiness endpoint, centralized error handler) into `backend/app.js`.
  - Converted `backend/controllers/dbController.js` from an import-time side effect into an explicit `connectDatabase()` function that validates required `MONGO_URL` and `JWT_SECRET` environment variables before connecting.
  - Configured `backend/server.js` to await `connectDatabase()` before calling `app.listen()`.
  - Added `backend/scripts/check.js` to recursively syntax-check all backend JavaScript files using `node --check`.
- **Relevant Files & Changes:**
  - Added: `backend/app.js`, `backend/scripts/check.js`
  - Modified: `backend/server.js`, `backend/controllers/dbController.js`, `backend/package.json`
- **Tests Actually Executed:**
  - *During Code0 session:* Verified invalid registration returns `400` without opening a MongoDB connection (`mongoose.connection.readyState === 0`), and `node --check` passed on `backend/server.js` and `backend/app.js`.
  - *During Antigravity final review:* Re-verified `npm.cmd --prefix backend run check` (30 JS files passed) and `GET /health` returning `503` when disconnected.
- **Verified Outcome:**
  Express routes and middleware can be imported and tested via Supertest without side-effect database connections; server startup fails fast when required configuration is missing.
- **Independent Developer Verification:**
  *Pending manual developer confirmation* (see Manual Verification Checklist below).
- **Screenshot / Commit Reference:**
  Code0 task `86739ba3` · Commit `b607b52`
- **Remaining Limitations:**
  `backend/vercel.json` still targets `server.js`, which awaits `connectDatabase()` and binds a port; serverless Vercel deployment behavior was not tested during the assessment.

---

## Activity 2: Authorization & Payment Correctness Improvements

- **Problem / Development Objective:**
  Fix critical authentication/authorization flaws (expired/invalid JWTs previously returning HTTP `200`, missing token returning `403`, unauthenticated Multer file uploads writing to disk before auth ran) and eliminate race conditions and cross-tenant exposure in follow-up bill payments (`PUT /api/bill/update/:billId`).
- **How Code0 Assisted (Task `a3f79580`):**
  Hardened JWT verification middleware, reordered supplier upload middleware, introduced integer-paise parsing (`backend/money.js`), and rewrote `UpdateBill` as an owner-scoped conditional MongoDB update pipeline.
- **Technical Implementation Decisions:**
  - Updated `backend/Middleware/auth.js` to accept `Authorization: Bearer <token>` (while retaining raw token compatibility), restrict verification to `{ algorithms: ['HS256'] }`, require a non-empty string `email` claim, and return `401` on missing/invalid/expired tokens (`503` if `JWT_SECRET` is unset).
  - Updated `backend/controllers/AuthController.js` to return a unified `401 Invalid email or password` for both unknown emails and wrong passwords.
  - Reordered `backend/routes/supplierRoutes.js` so `ensureAuthenticate` executes before `upload.single('image')`.
  - Created `backend/money.js` (`paise()`) to parse and validate monetary values in integer paise (max 2 decimal places).
  - Rewrote `UpdateBill` in `backend/controllers/BillController.js` to use a single `Bill.findOneAndUpdate` aggregation pipeline checking `{ _id: billId, owner }` and `$expr` balance limit while atomically updating `deposit` and appending to `history`; uses `Bill.exists(filter)` only on a `null` result to return `409` (excess payment) vs `404` (foreign/missing bill).
  - Updated `Frontend/src/Context/StoreContext.jsx` and `Frontend/src/component/CustomerHistory.jsx` so `updateBill` replaces the updated bill in the array rather than overwriting the entire `bill` array with the response object.
- **Relevant Files & Changes:**
  - Added: `backend/money.js`
  - Modified: `backend/Middleware/auth.js`, `backend/Middleware/AuthValidation.js`, `backend/Middleware/multer.js`, `backend/controllers/AuthController.js`, `backend/controllers/BillController.js`, `backend/controllers/SupplierController.js`, `backend/routes/supplierRoutes.js`, `Frontend/src/Context/StoreContext.jsx`, `Frontend/src/component/CustomerHistory.jsx`
- **Tests Actually Executed:**
  - *During Code0 session:* Offline unit suite reached 6 passing tests verifying 401 rejections, invalid payment rejection, conditional write filter/update shape, 404 vs 409 behavior, Bearer auth, and error redaction.
  - *During Antigravity final review:* Executed `backend/test/api.test.js` against a real MongoDB 8.3.16 single-node replica set — test `a foreign payment fails and competing payments cannot exceed the balance` **passed** (`[200, 409]` for concurrent payments, `404` for foreign account).
- **Verified Outcome:**
  Authentication fails closed with `401`, foreign accounts cannot modify or probe another tenant's bills, and concurrent payments cannot exceed a bill's `grandTotal`.
- **Independent Developer Verification:**
  *Pending manual developer confirmation* (see Manual Verification Checklist below).
- **Screenshot / Commit Reference:**
  Code0 task `a3f79580` · Commits `034c882`, `f31b6fe`, `59d1a31`
- **Remaining Limitations:**
  `PUT /api/bill/update/:billId` does not support an `Idempotency-Key` header; retrying a request after an ambiguous network failure could apply a second payment if remaining balance still allows it.

---

## Activity 3: Transactional Checkout & Inventory Consistency

- **Problem / Development Objective:**
  Prevent stock overselling, partial inventory decrements on mid-cart failures, client-side price/discount tampering, and floating-point drift during bill creation (`POST /api/bill/create`).
- **How Code0 Assisted (Task `0df8d327`):**
  Redesigned `CreateBill` around a single MongoDB multi-document transaction (`mongoose.connection.transaction`), server-authoritative catalog pricing, and integer-paise / basis-point math, and aligned frontend cart calculations.
- **Technical Implementation Decisions:**
  - Validated checkout payloads with Joi (1–100 unique `productId` entries, positive integer quantities, valid `deposit`).
  - Executed customer ownership lookup, sequential conditional stock decrements (`{ _id: productId, owner, quantity: { $gte: quantity } }`), and `Bill.save({ session })` on the same MongoDB `session`.
  - Ignored client-submitted `price`, `discount`, and `total` fields; computed each line total from stored `Product.sellingPrice` and `Product.discount` using `BigInt` basis-point arithmetic rounded once per line to the nearest paisa.
  - Added `productId` and `discount` fields to `Bill.items` in `backend/models/Bill.js` (additive schema change).
  - Failed closed with `503` when MongoDB does not support transactions (error code `20` or server selection error).
  - Updated `Frontend/src/component/billgenerator.jsx` to match integer-paise line totals and send validated cart payloads.
- **Relevant Files & Changes:**
  - Modified: `backend/controllers/BillController.js`, `backend/models/Bill.js`, `Frontend/src/component/billgenerator.jsx`
- **Tests Actually Executed:**
  - *During Code0 session:* Offline unit suite reached 10 passing tests covering malformed carts, stored pricing & single-session propagation, foreign customer `404`, excess deposit `400`, unavailable stock `409`, and unsupported transactions `503`.
  - *During Antigravity final review:* Executed `backend/test/api.test.js` against MongoDB 8.3.16 replica set — test `checkout rolls back a late failure and concurrent buyers cannot oversell` **passed** (second-item failure rolled back first-item stock to `1` with `0` bills; concurrent checkout on last unit returned `[201, 409]` with final stock `0` and `1` bill).
- **Verified Outcome:**
  Checkout is atomic, immune to client price tampering, rolls back cleanly on mid-cart failures, and prevents concurrent overselling.
- **Independent Developer Verification:**
  *Pending manual developer confirmation* (see Manual Verification Checklist below).
- **Screenshot / Commit Reference:**
  Code0 task `0df8d327` · Commits `f31b6fe`, `59d1a31`
- **Remaining Limitations:**
  Requires a MongoDB replica set or transaction-capable sharded cluster; standalone MongoDB servers return `503` by design.

---

## Activity 4: Automated Testing & Debugging

- **Problem / Development Objective:**
  Build a reliable automated backend test suite (unit + MongoDB integration), fix input validation/sanitization bugs across inventory and customer controllers, and resolve frontend ESLint errors, React hook dependency bugs, and Vite build issues.
- **How Code0 Assisted (Task `17d288e4`):**
  Built `backend/test/unit.test.js` (15 tests) and `backend/test/api.test.js` (3 replica-set integration tests), hardened `InventoryController.js`, `CustomerController.js`, `ProductController.js`, and `ProfileController.js`, and fixed 65 ESLint errors and 8 warnings across 20+ frontend components.
- **Technical Implementation Decisions:**
  - Separated offline unit tests (`npm run test:unit`) from database integration tests (`npm run test:integration`) after Code0's sandbox blocked downloading MongoDB 8.3.16 from `fastdl.mongodb.org` with `EACCES`.
  - Configured `backend/test/api.test.js` to support `MONGOMS_SYSTEM_BINARY` (or auto-detecting local Windows MongoDB installations) alongside a project-local binary cache (`backend/node_modules/.cache/mongodb-binaries`).
  - Hardened `InventoryController.js` with Joi validation, literal regex escaping on `search`, and owner enforcement; sanitized `CustomerController.js` error responses and escaped HTML in reminder emails.
  - Added `prop-types` to `Frontend/package.json`, switched `Frontend` build script to `vite build --configLoader native` to resolve an ancestor-directory access denial in Vite's default config bundler, and cleaned up React hooks and unused variables across frontend components.
- **Relevant Files & Changes:**
  - Added: `backend/test/unit.test.js`, `backend/test/api.test.js`
  - Modified: `backend/controllers/InventoryController.js`, `backend/controllers/CustomerController.js`, `backend/controllers/ProductController.js`, `backend/controllers/ProfileController.js`, `backend/package.json`, `backend/package-lock.json`, `Frontend/package.json`, `Frontend/package-lock.json`, `Frontend/vite.config.js`, and 22 files under `Frontend/src/`
- **Tests Actually Executed:**
  - *During Code0 session:*
    - `npm.cmd --prefix backend run test:unit`: **15 passed, 0 failed, 0 skipped**
    - `npm.cmd --prefix backend run test:integration`: **Blocked in Code0 sandbox** (`DownloadError ... EACCES` fetching `mongodb-windows-x86_64-8.3.16.zip`)
    - `npm.cmd --prefix backend run check`: **30 JS files passed**
    - `npm.cmd --prefix Frontend run lint`: **0 errors, 0 warnings** (down from 65 errors, 8 warnings)
    - `npm.cmd --prefix Frontend run build`: **Passed** (2,663 modules)
  - *During Antigravity final review (local Windows environment with network access, Node.js v24.21.0):*
    - `npm.cmd --prefix backend run check`: **Passed** (30 JS files)
    - `npm.cmd --prefix backend run test:unit`: **Passed** (15/15)
    - `npm.cmd --prefix backend run test:integration`: **Passed** (3/3 on MongoDB 8.3.16 replica set)
    - `npm.cmd --prefix backend test`: **Passed** (18/18 in 4.59s)
    - `npm.cmd --prefix Frontend run lint`: **Passed** (0 errors, 0 warnings)
    - `npm.cmd --prefix Frontend run build`: **Passed** (2,663 modules in 12.24s)
- **Verified Outcome:**
  All 18 automated backend tests (unit + real MongoDB replica-set integration), backend syntax checks, frontend lint, and frontend production build pass with zero failures.
- **Independent Developer Verification:**
  *Pending manual developer confirmation* (see Manual Verification Checklist below).
- **Screenshot / Commit Reference:**
  Code0 task `17d288e4` · Commits `a230c07`, `67649cc`, `da009b0`
- **Remaining Limitations:**
  No automated frontend component or browser end-to-end tests exist yet; Vite build emits non-blocking warnings for `caniuse-lite` age, BSON's externalized `crypto` import, and a >500 kB JS chunk.

---

## Activity 5: Repository Readiness & Documentation

- **Problem / Development Objective:**
  Ensure the repository is safe, reproducible, and ready for recruiter and engineering review: prevent secret leaks, provide safe environment templates, harden Docker/Compose configurations, and deliver accurate documentation.
- **How Code0 Assisted (Task `4f85bb90`):**
  Added `.gitignore`, `.dockerignore`, `backend/.dockerignore`, `backend/.env.example`, `Frontend/.env.example`, updated `dockerfile`, `backend/dockerfile`, and `docker-compose.yml` (Node 22, non-root `USER node`, health checks, optional `env_file`), reviewed the working-tree diff, and drafted the initial `readme.md` and `docs/CODE0_DEVELOPMENT_LOG.md`.
- **How Antigravity Assisted (Final Review):**
  Independently audited the full diff and secret scan, added `.code0/` to `.gitignore` so local AI session files cannot be committed, ran the pending MongoDB integration tests, expanded `readme.md` into the full structured submission README (with Mermaid architecture/ER diagrams and existing screenshots), structured this log into the 5-activity format while preserving all original Code0 evidence, and created the logical Git commit sequence.
- **Technical Implementation Decisions:**
  - Updated `backend/dockerfile` to multi-stage Node 22 (`npm ci --omit=dev`, `USER node`) and `dockerfile` to Node 22 + Nginx Alpine with `VITE_API_URL=/myapi`.
  - Updated `docker-compose.yml` to wait on `backend` `service_healthy` using native `node` `fetch` and `wget` health checks instead of `curl`.
  - Verified `git check-ignore` ignores `.env`, `node_modules/`, `dist/`, and `.code0/`.
- **Relevant Files & Changes:**
  - Added: `.gitignore`, `.dockerignore`, `backend/.dockerignore`, `backend/.env.example`, `Frontend/.env.example`, `docs/CODE0_DEVELOPMENT_LOG.md`
  - Modified: `dockerfile`, `backend/dockerfile`, `docker-compose.yml`, `readme.md`
- **Tests Actually Executed:**
  - `docker compose config --quiet`: **Passed** (exit code 0, verified in both Code0 and Antigravity sessions).
  - Secret pattern scan across tracked/working files: **Passed** (no hardcoded credentials or `.env` files).
  - `git diff --check`: **Passed** (no whitespace errors).
- **Verified Outcome:**
  Repository configuration is reproducible, free of committed secrets or AI session artifacts, and documented accurately against the verified codebase.
- **Independent Developer Verification:**
  *Pending manual developer confirmation* (see Manual Verification Checklist below).
- **Screenshot / Commit Reference:**
  Code0 task `4f85bb90` · Commit `4402de8` (infrastructure/templates) and the final documentation commit on this branch.
- **Remaining Limitations:**
  Full `docker compose up --build` image builds, live Gmail SMTP reminders, Cloudinary uploads, and hosted Vercel redeployment were not executed.

---

## Independent Developer Manual Verification Checklist

The following checks have **not** been claimed as completed by the developer yet and should be performed manually before final submission or production deployment:

- [ ] **Manual End-to-End Sale Walkthrough:** Start backend (connected to a MongoDB replica set) and frontend locally; sign up with a 10-digit phone number, add a product (stock `2`, selling price `₹100`, discount `10%`), add a customer, sell `1` unit with a `₹20` deposit, verify `₹90` total / `₹70` balance / `1` unit left, record a `₹70` payment in Customer History, and verify `₹0` balance and two history entries.
- [ ] **Manual Negative Checks:** Attempt an extra payment on the settled bill (expect `409`) and attempt paying that bill from a second account (expect `404`).
- [ ] **Optional External Service Smoke Tests:** Verify Gmail reminder delivery (`POST /api/customer/send-reminders`) and Cloudinary supplier receipt upload (`POST /api/supplier/supplier-data`) with real credentials in local `.env`.
- [ ] **Optional Container & Deployment Check:** Run `docker compose up --build` against a reachable MongoDB replica set, and redeploy Vercel if you want the live demo URL to reflect the assessment branch.
