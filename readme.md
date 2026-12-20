# ShopManager — Smart Inventory & Billing Management System

ShopManager is a full-stack MERN application built for small and medium retail businesses to manage inventory, generate itemized customer bills, track partial payments and outstanding balances, scan product QR codes, send payment reminders, and store supplier receipts.

This repository preserves the original ShopManager application (baseline `25d2d13`) and layers targeted reliability, security, transactional integrity, and automated testing improvements completed during the **Frigga Cloud Software Developer Intern Practical Assessment**.

## Links

- **GitHub Repository:** [yash-shende99/ShopManager-Smart-Inventory-Management-App](https://github.com/yash-shende99/ShopManager-Smart-Inventory-Management-App)
- **Existing Live Demo (Pre-Assessment `main` Branch):** [smart-inventory-management-system-frontend.vercel.app](https://smart-inventory-management-system-frontend.vercel.app/)
  > **Deployment Note:** The hosted Vercel demo currently reflects the pre-assessment `main` branch (`25d2d13`) and has **not** yet been redeployed with the assessment changes on the assessment branch.
- **Code0 Development Log:** [docs/CODE0_DEVELOPMENT_LOG.md](docs/CODE0_DEVELOPMENT_LOG.md)

---

## Table of Contents

1. [Problem Statement](#problem-statement)
2. [Proposed Solution](#proposed-solution)
3. [Application Screenshots](#application-screenshots)
4. [Core Features](#core-features)
5. [Technology Stack](#technology-stack)
6. [System Architecture](#system-architecture)
7. [Directory Structure](#directory-structure)
8. [Database Schema & Entity Relationships](#database-schema--entity-relationships)
9. [REST API Endpoints](#rest-api-endpoints)
10. [Authentication & Authorization Design](#authentication--authorization-design)
11. [Billing, Inventory & Payment Workflow](#billing-inventory--payment-workflow)
12. [Prerequisites](#prerequisites)
13. [Installation & Environment Configuration](#installation--environment-configuration)
14. [Running Locally](#running-locally)
15. [Automated Testing & Verification Results](#automated-testing--verification-results)
16. [Deployment](#deployment)
17. [Known Limitations & Future Roadmap](#known-limitations--future-roadmap)
18. [AI Development Experience with Code0](#ai-development-experience-with-code0)

---

## Problem Statement

Independent shopkeepers and small retailers frequently rely on paper registers or disconnected spreadsheets to track stock, bill customers, and follow up on credit balances ("khata" / partial payments). Common operational failures include:

- Overselling products when multiple bills are generated concurrently or when stock is not decremented atomically with bill creation.
- Inconsistent pricing, floating-point rounding drift, or accidental over-collection when recording partial customer payments.
- Lack of per-tenant data isolation, weak authentication handling, and manual tracking of overdue balances and supplier receipts.

---

## Proposed Solution

ShopManager unifies inventory control, point-of-sale billing, customer ledger tracking, and supplier receipt management in one web application:

- **Owner-scoped multi-tenant API:** Every inventory item, customer, bill, and supplier record is isolated to the authenticated shop owner's email derived from a verified JWT.
- **Transactional checkout:** Bill creation and inventory decrements execute inside a single MongoDB multi-document transaction using server-stored catalog prices and integer-paise arithmetic.
- **Atomic conditional payment updates:** Follow-up customer payments validate the remaining balance, update `deposit`, and append to `history` in a single conditional MongoDB update pipeline.
- **Retail productivity tools:** QR code generation/scanning, PDF bill printing, customer email reminders, stock analytics, and Cloudinary-backed supplier receipt uploads.

---

## Application Screenshots

Real UI screenshots captured from the ShopManager application (`docs/screenshots/`):

| Landing Page | Shop Owner Dashboard |
| :---: | :---: |
| ![Landing Page](docs/screenshots/homepage.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Inventory Management | Product Catalog & Low-Stock Alerts |
| :---: | :---: |
| ![Inventory Management](docs/screenshots/inventory-manager.png) | ![Product Inventory](docs/screenshots/product-list.png) |

| Bill Generator (POS & QR Scan) | Customer Accounts & Payment Reminders |
| :---: | :---: |
| ![Bill Generator](docs/screenshots/bill-generator.png) | ![Customer Accounts](docs/screenshots/customer-accounts.png) |

---

## Core Features

### Original ShopManager Application (Baseline `25d2d13`)
- Shop owner registration, login, and profile management.
- Inventory CRUD with low-stock reorder levels, expiration dates, QR code generation, and search.
- Point-of-sale bill generator with QR scanning, customer selection, partial deposits, and printable/PDF receipts.
- Customer ledger and payment history tracking with automated Gmail payment reminders.
- Supplier payment tracking with receipt image uploads via Cloudinary.
- Sales dashboard and stock analysis views.

### Assessment Improvements (Frigga Cloud Practical Assessment)
- **Strict Authentication & Authorization:** Replaced `200`/`403` auth errors with proper `401` responses, restricted JWT verification to `HS256`, supported `Bearer` and legacy raw tokens, enforced non-empty owner claims, and ensured authentication runs before Multer receipt uploads.
- **Transactional Checkout & Integer-Paise Pricing:** Rewrote `POST /api/bill/create` to run inside a single MongoDB transaction, ignore client-supplied prices/discounts/totals, compute line totals in integer paise (basis-point discounts), and fail closed (`503`) if transactions are unsupported.
- **Concurrency-Safe Payment Updates:** Rewrote `PUT /api/bill/update/:billId` to perform an owner-scoped conditional `findOneAndUpdate` pipeline so concurrent payments cannot exceed `grandTotal` and foreign bills return `404`.
- **Input Validation & Error Redaction:** Added Joi validation, literal regex escaping on inventory search, ownership override protection, sanitized `500` responses, and centralized Express error handling.
- **Operational Readiness & Testing:** Separated Express `app.js` from `server.js`, added `GET /health` readiness check, fail-fast startup env checks, `.env.example` templates, hardened Dockerfiles/Compose, fixed frontend ESLint/hook/payment-state bugs, and added 18 automated backend tests (15 unit + 3 MongoDB replica-set integration tests).

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, React Router 6, Tailwind CSS, Ant Design, Axios, Lucide React, React Icons, jsPDF, `qr-scanner`, `react-to-print`, React Toastify |
| **Backend** | Node.js 22+ (ESM), Express 5, Mongoose 8, Joi, `jsonwebtoken`, `bcrypt`, Multer, Nodemailer, Cloudinary SDK |
| **Database** | MongoDB (replica set or transaction-capable sharded cluster required for multi-document checkout transactions) |
| **Testing & Tooling** | Node.js built-in test runner (`node --test`), Supertest, `mongodb-memory-server-core`, ESLint 9 |
| **Containerization & Proxy** | Docker (multi-stage Node 22 + Nginx Alpine), Docker Compose, Nginx reverse proxy |

---

## System Architecture

```mermaid
flowchart LR
    Browser["Shop Owner Browser (React + Vite SPA)"]
    Nginx["Nginx Reverse Proxy (Port 80, Docker)"]
    API["Express 5 REST API (backend/app.js, Port 3000)"]
    Auth["JWT Auth & Joi Validation Middleware"]
    Mongo["MongoDB Replica Set (Transactions & Conditional Updates)"]
    Cloud["Cloudinary (Supplier Receipt Images)"]
    Mail["Gmail SMTP via Nodemailer (Payment Reminders)"]

    Browser -->|"HTTPS / HTTP (JWT Authorization)"| Nginx
    Browser -.->|"Direct in Local Dev (VITE_API_URL)"| API
    Nginx -->|"/myapi/* -> /api/*"| API
    API --> Auth
    Auth --> API
    API -->|"Mongoose ODM & Sessions"| Mongo
    API -->|"Multer Upload -> Cloudinary"| Cloud
    API -->|"Overdue Balance Alerts"| Mail
```

---

## Directory Structure

```text
ShopManager-Smart-Inventory-Management-App/
├── backend/
│   ├── config/
│   │   └── cloudinary.js          # Cloudinary upload helper and temp file cleanup
│   ├── controllers/
│   │   ├── AuthController.js      # Signup & login (bcrypt + JWT HS256)
│   │   ├── BillController.js      # Transactional checkout & atomic payment updates
│   │   ├── CustomerController.js  # Customer CRUD & overdue email reminders
│   │   ├── InventoryController.js # Owner-scoped product CRUD & literal regex search
│   │   ├── ProductController.js   # Catalog listing for billing
│   │   ├── ProfileController.js   # Shop owner profile fetch & update
│   │   ├── SupplierController.js  # Supplier ledger & receipt upload
│   │   └── dbController.js        # Fail-fast env validation & Mongoose connection
│   ├── Middleware/
│   │   ├── auth.js                # JWT HS256 verification (Bearer & raw token)
│   │   ├── AuthValidation.js      # Joi validation for signup/login
│   │   └── multer.js              # Local image upload filter (JPEG/PNG)
│   ├── models/
│   │   ├── Bill.js                # Itemized bills, totals, deposits & payment history
│   │   ├── Customer.js            # Customer directory scoped by owner
│   │   ├── Product.js             # Inventory catalog scoped by owner
│   │   ├── supplier.js            # Supplier payment records & receipt URLs
│   │   └── User.js                # Shop owner account (password stripped in toJSON)
│   ├── routes/                    # Express routers for auth, bill, customer, inventory, product, profile, supplier
│   ├── scripts/
│   │   └── check.js               # Recursive Node.js syntax check across backend JS files
│   ├── test/
│   │   ├── unit.test.js           # 15 offline HTTP & mocked persistence tests
│   │   └── api.test.js            # 3 MongoDB replica-set integration & concurrency tests
│   ├── app.js                     # Express app, CORS, /health, routes, error handler
│   ├── money.js                   # Integer-paise parser & validator
│   ├── server.js                  # Env bootstrap, DB connect & HTTP listener
│   ├── .env.example               # Safe backend environment template
│   └── dockerfile                 # Multi-stage Node 22 backend container
├── Frontend/
│   ├── public/                    # Static assets & application screenshots
│   ├── src/
│   │   ├── Context/
│   │   │   └── StoreContext.jsx   # Auth token, customer/bill state & API base URL
│   │   ├── component/             # UI views (billgenerator, inventorymanager, CustomerHistory, dashboard, etc.)
│   │   ├── App.jsx                # Application routes & layout
│   │   └── main.jsx               # React entry point
│   ├── .env.example               # Safe frontend environment template
│   └── vite.config.js             # Vite configuration
├── docs/
│   └── CODE0_DEVELOPMENT_LOG.md   # Detailed AI-assisted development & verification log
├── nginx/
│   └── default.conf               # SPA static hosting & /myapi reverse proxy
├── dockerfile                     # Multi-stage frontend build + Nginx runtime
├── docker-compose.yml             # Backend + Nginx orchestration with health checks
└── readme.md                      # Project documentation
```

---

## Database Schema & Entity Relationships

All operational collections (`Product`, `Customer`, `Bill`, `Supplier`) store an `owner` field matching the authenticated `User.email` to enforce strict per-tenant isolation.

```mermaid
erDiagram
    USER ||--o{ PRODUCT : "owns (owner = email)"
    USER ||--o{ CUSTOMER : "owns (owner = email)"
    USER ||--o{ BILL : "owns (owner = email)"
    USER ||--o{ SUPPLIER : "owns (owner = email)"
    CUSTOMER ||--o{ BILL : "linked via customerId (optional)"
    PRODUCT ||--o{ BILL : "referenced in items[].productId"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string password
        string phoneNumber
        date lastSMSNotificationDate
    }

    PRODUCT {
        ObjectId _id PK
        string owner
        string name
        string category
        number actualPrice
        number sellingPrice
        number quantity
        number reorderLevel
        string supplier
        number discount
        date expirationDate
    }

    CUSTOMER {
        ObjectId _id PK
        string owner
        string customerName
        string phoneNumber
        string email
    }

    BILL {
        ObjectId _id PK
        string owner
        string billNumber UK
        string customerId
        string customerName
        string phoneNumber
        number grandTotal
        number deposit
        number netQuantity
        array items
        array history
        date date
    }

    SUPPLIER {
        ObjectId _id PK
        string owner
        string supplierName
        string totalPayment
        string depositAmount
        string Date
        string imageUrl
    }
```

---

## REST API Endpoints

All protected endpoints require `Authorization: Bearer <token>` (legacy raw `<token>` headers are also accepted for backward compatibility). Missing, invalid, expired, or ownerless tokens return `401`.

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/health` | No | Readiness probe: returns `200 { status: "ready" }` when MongoDB is connected, `503` otherwise |
| `POST` | `/api/sign-up` | No | Register a shop owner (validates email, password, 10-digit phone; hashes password with bcrypt) |
| `POST` | `/api/login` | No | Authenticate shop owner and issue 24h `HS256` JWT (`401` on invalid credentials) |
| `GET` | `/api/profile` | Yes | Fetch authenticated shop owner's profile (password excluded via `toJSON`) |
| `POST` | `/api/manage-profile` | Yes | Update shop owner's business name and phone number |
| `GET` | `/api/inventory/list?search=` | Yes | List owner's products with optional literal, case-insensitive search on name, category, and supplier |
| `POST` | `/api/inventory/add` | Yes | Add a product with validated stock, prices (paise precision), and discount (`0–100%`) |
| `PUT` | `/api/inventory/update-product/:id` | Yes | Update owner-scoped product quantity, `actualPrice`, and `sellingPrice` |
| `DELETE` | `/api/inventory/delete/:id` | Yes | Delete an owner-scoped product (`404` if not found or foreign) |
| `GET` | `/api/products` | Yes | Fetch owner's product catalog for billing |
| `POST` | `/api/bill/create` | Yes | Transactional checkout: decrement stock and create bill in one MongoDB transaction |
| `GET` | `/api/bill/getbill` | Yes | Return all bills owned by the authenticated user |
| `PUT` | `/api/bill/update/:billId` | Yes | Record an additional payment with atomic balance check (`409` on overpayment, `404` on foreign/missing bill) |
| `GET` | `/api/customer/all` | Yes | List all customers belonging to the authenticated owner |
| `POST` | `/api/customer/add` | Yes | Create a validated customer record |
| `POST` | `/api/customer/send-reminders` | Yes | Send Gmail payment reminders to customers with outstanding balances older than `days` |
| `POST` | `/api/supplier/supplier-data` | Yes | Upload supplier receipt image (JPEG/PNG) to Cloudinary and save payment record |
| `GET` | `/api/supplier/suppliers` | Yes | List owner's supplier payment records |

---

## Authentication & Authorization Design

- **Password Storage:** Passwords are hashed using `bcrypt` (10 salt rounds) before saving to MongoDB, and `User.schema` strips `password` in `toJSON`.
- **Token Issuance & Verification:** `POST /api/login` signs tokens with `process.env.JWT_SECRET` (`expiresIn: "24h"`). `backend/Middleware/auth.js` verifies signatures strictly with `{ algorithms: ['HS256'] }`, validates that `user.email` is a non-empty string, and attaches `req.user`.
- **Fail-Closed Auth:** If `JWT_SECRET` is missing at runtime, auth middleware returns `503`; `dbController.js` also refuses to start the server without both `MONGO_URL` and `JWT_SECRET`.
- **Upload Gatekeeping:** On `POST /api/supplier/supplier-data`, `ensureAuthenticate` executes *before* `upload.single('image')` so unauthenticated callers cannot write temporary files to disk.
- **Tenant Isolation:** Every read, update, and delete query filters by `owner: req.user.email`. Client-supplied `owner` fields in request payloads are stripped or overwritten.

---

## Billing, Inventory & Payment Workflow

### 1. Integer-Paise Arithmetic (`backend/money.js`)
To avoid binary floating-point rounding bugs (e.g., `0.1 + 0.2`), monetary inputs and discounts are parsed via `paise(value)` into integer paise (up to 12 integer digits and at most 2 decimal places). Line discounts are computed in basis points using `BigInt` and rounded once per line to the nearest paisa.

### 2. Transactional Checkout (`POST /api/bill/create`)
Example request body:
```json
{
  "customerName": "Walk-in",
  "deposit": "20.00",
  "items": [{ "productId": "64af6422a9ab1a15c3d94201", "quantity": 1 }]
}
```
1. Joi validates the cart (1–100 unique `productId` entries, positive integer quantities, valid `deposit`).
2. Inside `mongoose.connection.transaction(async session => { ... })`:
   - If `customerId` is provided, the customer is verified under `{ _id: customerId, owner }` and the stored name/phone are used.
   - For each cart line, `Product.findOneAndUpdate({ _id: productId, owner, quantity: { $gte: quantity } }, { $inc: { quantity: -quantity }, $currentDate: { dateUpdated: true } }, { session })` atomically reserves stock.
   - Any missing product or insufficient stock throws `CheckoutError(409)` and aborts the transaction, rolling back all earlier decrements.
   - Server-stored `sellingPrice` and `discount` determine line totals and `grandTotal` (client-supplied prices/totals are ignored).
   - If `deposit > grandTotal`, the transaction aborts with `400`.
   - The `Bill` document is saved on the same `session` and returns `201`.
3. If MongoDB does not support transactions (e.g., standalone instance, error code `20`), checkout fails closed with `503` rather than writing partial stock changes.

### 3. Atomic Follow-Up Payments (`PUT /api/bill/update/:billId`)
Sending `{"history": "70.00"}` executes a single `Bill.findOneAndUpdate` aggregation pipeline scoped to `{ _id: billId, owner }` with an `$expr` guard ensuring `round(deposit * 100) + amountPaise <= round(grandTotal * 100)`. In one atomic write, `deposit` is incremented and the matching payment entry is appended to `history`. If no document matched, `Bill.exists({ _id: billId, owner })` distinguishes `409 Payment exceeds balance` from `404 Bill not found`.

---

## Prerequisites

- **Node.js:** v22.13+ (tested on Node.js v24.21.0) and npm
- **MongoDB:** Replica set (e.g., local `rs0` or MongoDB Atlas) or transaction-capable sharded cluster. A standalone MongoDB instance cannot execute `POST /api/bill/create`.
- **Optional (for full feature coverage):** Gmail App Password (payment reminders), Cloudinary account (supplier receipts), Docker & Docker Compose v2.24+ (containerized deployment).

---

## Installation & Environment Configuration

Run these commands from the repository root (PowerShell examples shown):

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix Frontend ci
Copy-Item backend/.env.example backend/.env
Copy-Item Frontend/.env.example Frontend/.env
```

Configure `backend/.env` and `Frontend/.env` using safe values (never commit `.env` files):

| File | Variable | Required | Example / Default | Purpose |
| :--- | :--- | :---: | :--- | :--- |
| `backend/.env` | `MONGO_URL` | Yes | `mongodb://127.0.0.1:27017/shopmanager?replicaSet=rs0` | MongoDB replica-set connection string |
| `backend/.env` | `JWT_SECRET` | Yes | `<generate-64-char-random-hex>` | Secret key for signing HS256 JWTs |
| `backend/.env` | `PORT` | No | `3000` | Backend HTTP port |
| `backend/.env` | `FRONTEND_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin (no trailing slash) |
| `backend/.env` | `EMAIL_USER` | Optional | `your-shop@gmail.com` | Gmail sender for overdue reminders |
| `backend/.env` | `EMAIL_PASS` | Optional | `<gmail-app-password>` | Gmail App Password for Nodemailer |
| `backend/.env` | `CLOUDINARY_NAME` | Optional | `<your-cloud-name>` | Cloudinary cloud name for receipts |
| `backend/.env` | `CLOUDINARY_API_KEY` | Optional | `<your-api-key>` | Cloudinary API key |
| `backend/.env` | `CLOUDINARY_API_SECRET` | Optional | `<your-api-secret>` | Cloudinary API secret |
| `Frontend/.env` | `VITE_API_URL` | No | `http://localhost:3000` | Backend API base URL (omit trailing `/api`; embedded at build time) |

---

## Running Locally

Start the backend and frontend in separate terminals:

```powershell
# Terminal 1: Backend API (waits for MongoDB before listening)
npm.cmd --prefix backend start
```

```powershell
# Terminal 2: Frontend Vite dev server
npm.cmd --prefix Frontend run dev
```

- Frontend URL: `http://localhost:5173`
- Backend health check: `http://localhost:3000/health`

---

## Automated Testing & Verification Results

### Commands

```powershell
# Backend syntax verification (all 30 JS files)
npm.cmd --prefix backend run check

# Offline backend unit tests (HTTP & mocked persistence)
npm.cmd --prefix backend run test:unit

# MongoDB replica-set integration tests (mongodb-memory-server-core)
npm.cmd --prefix backend run test:integration

# Full backend test suite (unit + integration)
npm.cmd --prefix backend test

# Frontend lint & production build
npm.cmd --prefix Frontend run lint
npm.cmd --prefix Frontend run build

# Docker Compose configuration validation
docker compose config --quiet
```

> **Tip for local MongoDB Server:** If MongoDB is already installed locally, set `$env:MONGOMS_SYSTEM_BINARY = 'C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe'` before running `test:integration` to skip downloading the MongoDB binary into `backend/node_modules/.cache/mongodb-binaries`.

### Actual Verified Results

All checks below were executed against the current working tree on Node.js `v24.21.0`:

| Check | Command | Result |
| :--- | :--- | :--- |
| Backend syntax check | `npm.cmd --prefix backend run check` | **Passed** — 30 JS files checked, exit code 0 |
| Backend unit tests | `npm.cmd --prefix backend run test:unit` | **Passed** — 15/15 passed, 0 failed, 0 skipped |
| Backend MongoDB integration tests | `npm.cmd --prefix backend run test:integration` | **Passed** — 3/3 passed on temporary MongoDB 8.3.16 single-node replica set (signup/login, concurrent payment cap & foreign bill isolation, transactional rollback & concurrent oversell prevention) |
| Combined backend test suite | `npm.cmd --prefix backend test` | **Passed** — 18/18 passed in 4.59s |
| Frontend lint | `npm.cmd --prefix Frontend run lint` | **Passed** — 0 errors, 0 warnings |
| Frontend production build | `npm.cmd --prefix Frontend run build` | **Passed** — 2,663 modules transformed into `Frontend/dist` |
| Docker Compose config | `docker compose config --quiet` | **Passed** — exit code 0 |

---

## Deployment

### Option 1: Docker Compose (Recommended for Self-Hosted / VM Deployment)
Requires Docker Compose 2.24+ (for `required: false` on `env_file`).

1. Configure `backend/.env` with a `MONGO_URL` reachable from inside the backend container (note: `127.0.0.1` inside a container refers to the container itself; use MongoDB Atlas or a host-reachable replica set) and set `JWT_SECRET` and `FRONTEND_ORIGIN`.
2. Build and start the stack:
   ```powershell
   docker compose up --build
   ```
3. Nginx serves the production React build on port `80` and proxies `/myapi/api/...` to `backend:3000/api/...`, waiting for `GET /health` to pass before routing traffic.

### Option 2: Vercel (Frontend + Serverless Backend)
- The repository includes `backend/vercel.json` for Vercel Node deployment and Vite static output (`Frontend/dist`) for frontend hosting.
- Configure `VITE_API_URL` in the frontend deployment and `MONGO_URL` (MongoDB Atlas replica set), `JWT_SECRET`, and `FRONTEND_ORIGIN` in the backend deployment.

---

## Known Limitations & Future Roadmap

### Known Limitations
- **Payment Retry Idempotency:** `PUT /api/bill/update/:billId` prevents overpayments atomically, but does not yet accept an `Idempotency-Key` header; callers should inspect bill history before retrying requests with uncertain network outcomes.
- **Legacy Frontend Dependencies:** `Frontend/package.json` retains some unused server-side packages from the original repository setup (`express`, `mongoose`, `bcrypt`, `twilio`) and produces non-blocking Vite build warnings for bundle size (>500 kB chunk), outdated `caniuse-lite`, and BSON's externalized `crypto` import.
- **Unexercised External Services in CI:** Live Gmail SMTP delivery, Cloudinary uploads, full Docker image builds, and end-to-end browser UI clicks were not executed in the automated suite.
- **Hosted Demo Sync:** The existing Vercel demo link still serves the pre-assessment `main` branch until the assessment branch is merged and redeployed.

### Future Roadmap
- Add idempotency keys for payment mutations and rate limiting on authentication endpoints.
- Split large frontend chunks with route-level `React.lazy` imports and prune unused packages from `Frontend/package.json`.
- Add Playwright/Cypress end-to-end tests covering the full UI checkout and customer ledger flow.
- Expand supplier ledger numeric schema types (migrating `Supplier.totalPayment` / `depositAmount` from strings to numbers).

---

## AI Development Experience with Code0

Assessment-specific engineering improvements were developed using the **Code0 VS Code extension (powered by OpenAI Codex)** on branch `code0/c-users-yash-code0-plans-shopmanager-frigga-assessment` (work item `6b27d39d9fdaa47ee653515f`), followed by an independent final review, MongoDB integration test execution, and documentation polish assisted by **Antigravity**.

Key takeaways from using Code0 during the assessment:
- **Rapid defect discovery & architectural separation:** Code0 helped trace cross-cutting auth, pricing, and concurrency bugs across controllers and cleanly decoupled `backend/app.js` from `backend/server.js` for testability.
- **Disciplined verification over assumptions:** When Code0's sandbox hit an `EACCES` network block downloading MongoDB for integration tests, it separated `test:unit` and `test:integration` rather than faking database coverage, and documented the exact gap. During final review in an environment with network access, those 3 MongoDB replica-set integration tests passed on the first run.
- **Clear attribution & human oversight:** All Code0 task evidence, commands, and remaining manual checks are preserved transparently in [docs/CODE0_DEVELOPMENT_LOG.md](docs/CODE0_DEVELOPMENT_LOG.md).
