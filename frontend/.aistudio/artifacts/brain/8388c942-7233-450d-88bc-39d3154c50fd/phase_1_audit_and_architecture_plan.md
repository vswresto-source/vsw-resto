# Phase 1: Existing Project Audit & Python Backend Architectural Design

**Project**: VSW Restaurant OS  
**Role**: Senior Python Backend Architect & Full-Stack SaaS Engineer  
**Date**: November 2026  
**Status**: Phase 1 Completed (Audit & Foundation Blueprint)

---

## 1. Executive Summary & Existing System Audit

A thorough inspection of the repository was conducted across frontend source files, Firebase schemas, security rules, and the initial Python micro-services.

### 1.1 Frontend Architecture & Component Inspection
- **Framework & Entry**: Vite + React 18 SPA with TypeScript, Tailwind CSS, Lucide icons, and custom lightweight client-side routing (`src/lib/router.tsx`).
- **Mobile-First Customer Flow** (`src/pages/customer/CustomerMenu.tsx`):
  - Table context extracted via URL path (`/menu/:restaurantId/:tableNumber` or `/table/:tableId`) with secure QR token verification parameter `?t=...`.
  - Item catalog rendered with category filters, dietary indicators (Veg/Non-Veg/Spicy), and live search.
  - Cart state maintained locally with strict integer paise arithmetic (`subtotalPaise`, `gstPaise`, `totalPaise`).
  - Integrated Rewards & Coins checkout widget allowing redemption of previously available coins.
  - Dual payment mode: **PhonePe UPI** (in-app dynamic UPI QR & intent deep links) or **Counter Cash**.
  - Submits order to Firestore `orders` collection with generated customer session token and navigates to `OrderStatusPage.tsx`.
- **Owner Dashboard & KDS** (`src/pages/app/RestaurantApp.tsx`):
  - Real-time order monitoring using Firestore `onSnapshot` listeners.
  - Tabs: **Orders** (live pipeline), **Kitchen / KDS** (status progression: `pending` -> `accepted` -> `preparing` -> `ready` -> `served`), **Menu Management** (categories, items, prices in paise), **Tables & QR Generator** (PDF/modal printable QR codes with embedded secure tokens), **Reports** (IST daily sales and reconciliation), **Rewards Manager** (tenant config & coin balances), and **Settings**.
- **Authentication Context** (`src/context/AuthContext.tsx`):
  - Manages Firebase Auth state (`GoogleAuthProvider`, `signInWithPopup`, Phone Auth, Email/Password, and Demo Mode fallback).
  - Handles active restaurant context switching for multi-unit owners.

### 1.2 Existing Database & Firestore Blueprint Audit
The project currently uses Firebase Firestore (`ai-studio-vswqrrestauranto-8388c942-7233-450d-88bc-39d3154c50fd`) with schemas formally defined in `firebase-blueprint.json`:

| Collection | Role & Primary Fields | Current Operational Usage |
| :--- | :--- | :--- |
| `/restaurants/{id}` | Profile, ownerId, GST %, currency (`INR`), address, UPI VPA | Tenant profile and billing metadata |
| `/categories/{id}` | `restaurantId`, `name`, `sortOrder`, `isActive` | Menu categorization |
| `/menuItems/{id}` | `restaurantId`, `categoryId`, `pricePaise`, `isVeg`, `isAvailable` | Menu items with strict integer paise |
| `/tables/{id}` | `restaurantId`, `tableNumber`, `capacity`, `qrToken`, `section` | Dine-in tables with unguessable tokens |
| `/orders/{id}` | `restaurantId`, `tableId`, items array, paise totals, `status`, `paymentStatus` | Live order queue and customer tracking |
| `/restaurantMembers/{id}` | `userId`, `userEmail`, `restaurantId`, `role` (`owner`/`staff`/`kitchen`) | Staff authorization mapping |
| `/rewardConfigs/{id}` | `restaurantId`, `rewardRatePercent`, `coinValuePaise`, `maxRedeemPercent` | Outlet loyalty configuration |
| `/customerWallets/{id}` | `restaurantId`, `customerPhone`, `availableCoins`, `lifetimeEarned` | Customer coin balances per outlet |
| `/rewardTransactions/{id}` | `restaurantId`, `customerPhone`, `orderId`, `type`, `coins`, `balanceAfter` | Double-entry coin ledger |
| `/demoEnquiries/{id}` | Sales enquiries from landing page | Marketing lead capture |

### 1.3 Existing Python Micro-Backend Audit
- `/backend/models.py`: Python dataclasses implementing integer paise validation, ISO 8601 UTC timestamps, and Indian phone sanitation (`+91` / 10-digit).
- `/backend/services/rewards_service.py`: Double-entry coin ledger engine implementing the critical business rule: **coins earned on Order N are only credited after payment verification and cannot be used on that same order**. Includes cancellation reversal logic and idempotency protection.
- `/backend/tests/test_rewards.py`: 5 automated unit test cases passing in `0.010s`.
- `/backend/app.py`: Functional HTTP microservice serving `/health`, `/api/rewards/*`, and `/api/orders/*`.

---

## 2. Authoritative Data Ownership & Dual-Database Architecture

To ensure data integrity, ACID transactional compliance, and real-time frontend responsiveness, the data ownership boundaries are strictly demarcated between **PostgreSQL** and **Firebase Firestore**.

```
+-----------------------------------------------------------------------------------+
|                                 CLIENT APPLICATIONS                               |
|   +--------------------------+                     +--------------------------+   |
|   |  Customer Mobile PWA     |                     | Restaurant Dashboard     |   |
|   |  (QR Scan / Dine-In Menu)|                     | & KDS Terminal (React)   |   |
|   +------------+-------------+                     +------------+-------------+   |
+----------------|------------------------------------------------|-----------------+
                 | HTTP / REST (v1)                               | HTTP / REST (v1)
                 v                                                v
+-----------------------------------------------------------------------------------+
|                         VSW PYTHON BACKEND (FastAPI)                              |
|  - JWT / Firebase Admin Auth Verification      - PhonePe Webhook Validation       |
|  - Multi-Tenant Row-Level Enforcement          - Integer Paise Billing Engine     |
|  - Authoritative Double-Entry Coin Ledger      - Role-Based Access Control (RBAC) |
+------------------------+-----------------------------------+----------------------+
                         |                                   |
         Write-through / | Real-time event sync              | ACID Transactions /
         Status updates  |                                   | System of Record
                         v                                   v
          +-----------------------------+     +-----------------------------+
          |      FIREBASE FIRESTORE     |     |          POSTGRESQL         |
          |  (Live Operational Layer)   |     |    (Authoritative Record)   |
          |                             |     |                             |
          | - Active KDS order queue    |     | - Multi-tenant accounts     |
          | - Real-time order status    |     | - Branches, tables, menus   |
          | - Instant customer notices  |     | - Authoritative ledger      |
          | - Mobile cache & offline    |     | - Orders, Bills, Payments   |
          |                             |     | - Inventory, Stock in/out   |
          |                             |     | - SaaS Super-Admin & Subscriptions
          +-----------------------------+     +-----------------------------+
```

### Data Ownership Rules
1. **PostgreSQL as Authoritative Source of Record**:
   - `tenants`, `branches`, `staff_members`, `menu_categories`, `menu_items`, `tables`.
   - `orders`, `order_items`, `bills`, `payments`, `payment_transactions`.
   - `reward_configs`, `customer_wallets`, `reward_transactions` (Double-entry coin ledger).
   - `inventory_items`, `purchase_orders`, `stock_adjustments`, `waste_records`.
   - `saas_subscriptions`, `saas_invoices`, `audit_logs`.
2. **Firestore as Synchronized Real-Time Operational Layer**:
   - When an order is placed, verified, or transitioned in PostgreSQL, the backend broadcasts status updates to Firestore (`orders/{orderId}`) so that the kitchen display system (KDS) and customer order status screens receive zero-latency push updates via Firestore's `onSnapshot` protocol without polling.
   - Menu catalog in Firestore acts as a high-speed CDN cache for customer QR scans.

---

## 3. Multi-Tenant Isolation & Security Model

### 3.1 Tenant Identification & Context Injection
- Every database query for tenant-scoped resources includes `WHERE restaurant_id = :tenant_id` (and optionally `AND branch_id = :branch_id`).
- Incoming requests to `/api/v1/*` must pass through the `TenantContextMiddleware` and FastAPI dependency `get_current_tenant`.
- The `restaurant_id` is never accepted from unverified request parameters:
  - For **Staff/Owners**: Extracted from the verified Firebase Auth token claims or the verified `restaurant_members` table association.
  - For **Customers (Public QR)**: Derived exclusively from cryptographically signed table QR tokens (`qr_token`), which resolve to a specific `restaurant_id` and `table_id`.

### 3.2 Security Rules
1. **Token Verification**: Every non-public route validates the `Authorization: Bearer <id_token>` header using the `firebase_admin.auth.verify_id_token` SDK.
2. **Role-Based Access Control (RBAC)**:
   - `SUPER_ADMIN`: Full access to tenant management, platform metrics, and subscription billing.
   - `RESTAURANT_OWNER`: Full administrative access to their own tenant's branches, menus, staff, rewards, and financials.
   - `BRANCH_MANAGER`: Operational access to a specific branch's KDS, tables, inventory, and daily reports.
   - `CASHIER_POS`: Access to order creation, billing, payments, and receipt printing.
   - `KITCHEN_STAFF`: Read-and-update access only to active KDS order lifecycle statuses (`preparing`, `ready`).
   - `WAITER`: Access to assign tables, submit table orders, and mark orders as served.
   - `CUSTOMER`: Read access to menu and write access to create dine-in orders bound to their active table token.
3. **Financial Invariance**: All prices, discounts, GST, and bill totals are represented strictly in integer paise ($1\text{ INR} = 100\text{ paise}$). Floating-point values are prohibited in database schemas and business logic.

---

## 4. REST API Domain Architecture (`/api/v1`)

The FastAPI application mounts 17 distinct versioned routers:

```
/api/v1
  ├── /health             # Health check, DB ping, runtime metrics
  ├── /auth               # Firebase token verification, session exchange, user profile
  ├── /restaurants        # Restaurant tenant profile, settings, branding, GST VPA
  ├── /branches           # Multi-outlet branch configuration and operating hours
  ├── /tables             # Table layout, capacity, sections, and secure QR generation
  ├── /menu               # Categories, menu items, dietary tags, stock availability
  ├── /customers          # Customer directory, contact details, dining history
  ├── /orders             # Customer dine-in orders, cart validation, lifecycle transitions
  ├── /payments           # PhonePe UPI payment initiation, webhook verification, cash collection
  ├── /pos                # POS counter billing, split bills, receipt printing, cash drawers
  ├── /kitchen            # KDS live queue, ticket generation, station filtering
  ├── /waiters            # Waiter table assignments, service calls, order assistance
  ├── /inventory          # Stock management, ingredients, suppliers, wastage, low-stock alerts
  ├── /rewards            # Authoritative double-entry coin ledger, wallet balance, config
  ├── /crm                # Promo codes, targeted discounts, customer retention campaigns
  ├── /subscriptions      # SaaS tier plans, recurring billing, feature entitlement
  ├── /admin              # Super-admin multi-tenant dashboard, system stats, audit log
  └── /reports            # Daily sales, GST reports, item performance, revenue analytics
```

---

## 5. Development Roadmap: Phases 1 to 10

| Phase | Description | Deliverables |
| :--- | :--- | :--- |
| **Phase 1** | **Audit & Architecture (Current)** | Repository audit, data ownership blueprint, modular directory skeleton, core configuration, and requirements specification. |
| **Phase 2** | **Backend Foundation & Health** | FastAPI main application, CORS middleware, structured error handlers, unified Pydantic response models, `/api/v1/health` endpoint, and Pytest verification. |
| **Phase 3** | **PostgreSQL Connection & Alembic** | SQLAlchemy 2 session management, database engine, Base ORM models, Alembic environment, and initial database migrations. |
| **Phase 4** | **Firebase Admin Auth & RBAC** | Firebase Admin SDK integration, Bearer token dependency, tenant authorization middleware, and user context injection. |
| **Phase 5** | **Restaurants, Branches & Menus** | Models, schemas, repositories, and endpoints for restaurants, branches, categories, items, and tables with QR tokens. |
| **Phase 6** | **Ordering & PhonePe Payments** | Dine-in order state machine, integer paise cart validation, PhonePe UPI PG initiation, signature verification, and webhook handling. |
| **Phase 7** | **POS Billing & Kitchen KDS** | POS billing calculations (GST, discounts, splits), counter payment collection, real-time KDS state transitions, and Firestore event emission. |
| **Phase 8** | **Rewards Ledger, Inventory & CRM** | Complete double-entry coin ledger with post-payment earning invariant, stock in/out inventory engine, and promo discounts. |
| **Phase 9** | **SaaS Super-Admin & Analytics** | Multi-tenant SaaS subscription management, super-admin metrics, daily reconciliation reports, and GST audit exports. |
| **Phase 10** | **Automated Testing & Deployment** | Pytest test suite covering all modules, Docker container build, environment documentation, and Cloud Run / production deployment guide. |
