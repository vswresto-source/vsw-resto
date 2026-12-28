# VSW Restaurant OS — Python Backend (FastAPI + PostgreSQL + Firebase Auth)

Production-ready, multi-tenant restaurant management SaaS backend for **VSW Restaurant OS**.

---

## 1. Architecture Overview

- **Framework**: Python 3.10+, FastAPI (with zero-dependency fallback HTTP dispatcher)
- **Database**: PostgreSQL 16 with SQLAlchemy 2 ORM & safe Alembic migrations
- **Authentication**: Firebase Admin SDK token verification with Tenant Role-Based Access Control (RBAC)
- **Payments**: Direct UPI intent creation and backend-recorded counter collection; PhonePe Gateway verification is not configured
- **Accounting & Pricing**: Strict **integer paise arithmetic** (1 INR = 100 paise; e.g. ₹150.00 = 15000 paise)
- **Containerization**: Multi-stage Docker container with non-root security user & `docker-compose.yml`

---

## 2. Directory Structure

```
backend/
├── app/
│   ├── main.py                         # FastAPI app entrypoint & standalone HTTP fallback runner
│   ├── core/
│   │   ├── config.py                   # Pydantic v2 settings & environment variables
│   │   └── exceptions.py               # RFC 7807 compliant enterprise exception hierarchy
│   ├── database/
│   │   └── session.py                  # SQLAlchemy 2 engine, sessionmaker, and Base
│   ├── models/
│   │   ├── base.py                     # BaseModelMixin and TenantScopedMixin
│   │   ├── restaurant.py               # Restaurants, Branches, and Staff Members
│   │   ├── table.py                    # Physical tables & unguessable QR tokens
│   │   ├── menu.py                     # Menu categories & items (integer paise)
│   │   ├── order.py                    # Dine-in orders & line items
│   │   ├── payment.py                  # Idempotent payment records & ledger hooks
│   │   └── reward.py                   # Double-entry coin ledger & customer wallets
│   ├── schemas/
│   │   ├── auth.py                     # Firebase UserContext & TenantMembership
│   │   ├── restaurant.py               # Restaurant & Branch DTOs
│   │   ├── table.py                    # Table & QR scan resolver DTOs
│   │   ├── menu.py                     # Category & Menu dish DTOs
│   │   ├── order.py                    # Dine-in order DTOs
│   │   ├── payment.py                  # PhonePe UPI & Counter collect DTOs
│   │   ├── pos_kitchen.py              # KDS tickets, bulk prep & POS reconciliation
│   │   ├── rewards_crm.py              # Double-entry coin ledger & inventory DTOs
│   │   └── admin_reporting.py          # Super-admin metrics, subscriptions & sales analytics
│   ├── repositories/
│   │   ├── restaurant_repo.py          # Restaurant, branch, and staff persistence
│   │   ├── table_repo.py               # Tables & cryptographic QR generation
│   │   ├── menu_repo.py                # Dish catalog & availability toggle
│   │   ├── order_repo.py               # Order sequences & items
│   │   ├── payment_repo.py             # Idempotency deduplication & transactions
│   │   ├── reward_repo.py              # Double-entry coin ledger journal
│   │   └── inventory_repo.py          # Ingredient stock movements & alerts
│   ├── services/
│   │   ├── restaurant_service.py       # Restaurant policies & tenant isolation
│   │   ├── table_service.py            # QR resolution & table allocation
│   │   ├── menu_service.py             # Pricing math & stock management
│   │   ├── order_service.py            # Order lifecycle & paise math
│   │   ├── payment_service.py          # PhonePe UPI & counter cash flows
│   │   ├── kitchen_service.py          # KDS queue & chef bulk prep aggregation
│   │   ├── pos_service.py              # Daily financial reconciliation
│   │   ├── reward_service.py           # Post-payment coin credits & redemptions
│   │   ├── inventory_service.py        # Stock in/out, wastage & thresholds
│   │   ├── admin_service.py            # Super-admin stats & subscription tiers
│   │   └── reporting_service.py        # Sales analytics & top dish KPIs
│   ├── api/v1/
│   │   ├── router.py                   # Master v1 router mounting all 17 domain services
│   │   └── endpoints/
│   │       ├── health.py               # /api/v1/health diagnostic endpoint
│   │       ├── auth.py                 # /api/v1/auth/verify & /me
│   │       ├── restaurants.py          # /api/v1/restaurants & /branches
│   │       ├── tables.py               # /api/v1/tables & /tables/qr/{token}
│   │       ├── menu.py                 # /api/v1/menu/categories & /items
│   │       ├── orders.py               # /api/v1/orders
│   │       ├── payments.py             # /api/v1/payments (PhonePe & Cash)
│   │       ├── kitchen.py              # /api/v1/kitchen/tickets & /bulk-prep
│   │       ├── pos.py                  # /api/v1/pos/reconciliation & /waiter-assign
│   │       ├── rewards.py              # /api/v1/rewards/wallet & /credit & /redeem
│   │       ├── inventory.py            # /api/v1/inventory/items & /low-stock
│   │       ├── admin.py                # /api/v1/admin/stats & /restaurants
│   │       ├── subscriptions.py        # /api/v1/subscriptions/plans & /current
│   │       └── reports.py              # /api/v1/reports/sales-summary
│   └── tests/
│       ├── test_foundation.py          # Health check & exception hierarchy tests
│       ├── test_database.py            # SQLAlchemy models & migrations tests
│       ├── test_auth.py                # Firebase auth & tenant isolation tests
│       ├── test_restaurants_and_menu.py# Restaurant, table QR, & menu tests
│       ├── test_orders_and_payments.py # Order paise math & PhonePe UPI tests
│       ├── test_pos_and_kitchen.py     # KDS bulk prep & POS reconciliation tests
│       ├── test_rewards_and_inventory.py# Double-entry coin ledger & stock tests
│       └── test_admin_and_reports.py   # SaaS super-admin & analytics tests
├── alembic/
│   ├── env.py
│   └── versions/
│       └── 001_initial_schema.py       # Safe idempotent migration for all 12 tables
├── Dockerfile                          # Multi-stage production container
├── docker-compose.yml                  # PostgreSQL 16 + FastAPI compose setup
├── requirements.txt                    # Production dependencies
└── README.md
```

---

## 3. Versioned REST API Namespace (`/api/v1`)

| Module | Method | Path | Description | Access |
|---|---|---|---|---|
| **Health** | `GET` | `/api/v1/health` | Health and diagnostic service status | Public |
| **Auth** | `POST` | `/api/v1/auth/verify` | Verify Firebase ID token & resolve tenant roles | Public |
| **Auth** | `GET` | `/api/v1/auth/me` | Current authenticated user profile | Bearer Token |
| **Restaurants** | `GET` | `/api/v1/restaurants` | List restaurants accessible by user | Authenticated |
| **Restaurants** | `POST` | `/api/v1/restaurants` | Register new restaurant tenant | Authenticated |
| **Restaurants** | `GET` | `/api/v1/restaurants/{id}` | Get restaurant settings & branches | Tenant User |
| **Restaurants** | `PUT` | `/api/v1/restaurants/{id}` | Update UPI VPA, GST, or payment policy | Owner / Admin |
| **Tables** | `GET` | `/api/v1/tables/qr/{qr_token}`| Resolve scanned table QR token | **Public Customer** |
| **Tables** | `GET` | `/api/v1/tables` | List dining tables for a restaurant | Tenant User |
| **Tables** | `POST` | `/api/v1/tables` | Create table & generate unguessable QR token | Manager / Owner |
| **Menu** | `GET` | `/api/v1/menu/categories` | List active categories | Public |
| **Menu** | `GET` | `/api/v1/menu/items` | List dishes with integer paise prices | Public |
| **Menu** | `POST` | `/api/v1/menu/items` | Add new dish | Manager / Owner |
| **Menu** | `PATCH`| `/api/v1/menu/items/{id}/availability` | Toggle dish 86 (in/out of stock) | Kitchen / Staff |
| **Orders** | `POST` | `/api/v1/orders` | Create customer QR dine-in order | Public Customer / Staff |
| **Orders** | `GET` | `/api/v1/orders/track/{order_id}?token=...` | Track a customer order using its server-issued session token | Public Customer |
| **Orders** | `GET` | `/api/v1/orders` | List orders for restaurant | Staff / Kitchen |
| **Orders** | `PATCH`| `/api/v1/orders/{id}/status` | Transition order status (pending/preparing/ready) | Kitchen / Waiter |
| **Payments** | `POST` | `/api/v1/payments/phonepe/initiate` | Create PhonePe Standard Checkout session for a tracked customer order | Customer |
| **Payments** | `GET` | `/api/v1/payments/phonepe/status/{order_id}` | Verify order status server-to-server with PhonePe (`X-Order-Session` header) | Customer |
| **Payments** | `POST` | `/api/v1/payments/phonepe/verify` | Reject client-submitted payment status; only PhonePe status API can confirm payment | Customer / POS |
| **Payments** | `POST` | `/api/v1/payments/counter-collect` | Collect cash / counter UPI at table | Waiter / Cashier |
| **Kitchen** | `GET` | `/api/v1/kitchen/tickets` | Live KDS tickets needing cooking | Kitchen Staff |
| **Kitchen** | `GET` | `/api/v1/kitchen/bulk-prep` | Aggregated bulk cooking quantities for chefs | Head Chef |
| **POS** | `POST` | `/api/v1/pos/waiter-assign` | Assign waiter to active table order | Captain / Manager |
| **POS** | `GET` | `/api/v1/pos/reconciliation` | Daily sales, GST, and settlement report | Owner / Manager |
| **Rewards** | `GET` | `/api/v1/rewards/wallet/{phone}`| Check customer loyalty coin balance | Customer / POS |
| **Rewards** | `POST` | `/api/v1/rewards/credit` | Idempotently credit coins after payment | System Hook |
| **Rewards** | `POST` | `/api/v1/rewards/redeem` | Redeem coins for discount on active bill | Customer / POS |
| **Inventory**| `GET` | `/api/v1/inventory/items` | Raw ingredient stock levels | Kitchen / Owner |
| **Inventory**| `POST` | `/api/v1/inventory/adjust` | Record stock in, kitchen usage, or wastage | Kitchen Staff |
| **Inventory**| `GET` | `/api/v1/inventory/low-stock` | Low-stock threshold alerts | Kitchen Staff |
| **Admin** | `GET` | `/api/v1/admin/stats` | Platform-wide GMV, tenant counts, health | **Super-Admin** |
| **Admin** | `GET` | `/api/v1/admin/restaurants` | Manage all platform tenants | **Super-Admin** |
| **Subscriptions**| `GET` | `/api/v1/subscriptions/plans` | Catalog of SaaS subscription tiers | Public |
| **Subscriptions**| `GET` | `/api/v1/subscriptions/current` | Active subscription plan for tenant | Tenant Owner |
| **Reports** | `GET` | `/api/v1/reports/sales-summary` | Revenue breakdown & top dishes | Tenant Owner |

---

## PhonePe Standard Checkout

The customer checkout redirects to PhonePe's hosted checkout page. The backend obtains an OAuth access token, creates the payment session, and confirms payment only after the PhonePe Order Status API reports `COMPLETED` with the exact expected amount and a completed transaction ID. Redirects, browser responses, UPI intents, and customer-submitted status values never mark an order paid.

Configure these backend environment variables from the PhonePe Business dashboard; do not commit credentials:

```env
PHONEPE_CLIENT_ID=
PHONEPE_CLIENT_SECRET=
PHONEPE_CLIENT_VERSION=
PHONEPE_ENV=SANDBOX
PHONEPE_REDIRECT_URL="http://localhost:3000/#/order-status/{restaurant_id}/{order_id}?phonepe=return"
```

Use `PHONEPE_ENV=PRODUCTION` and an HTTPS frontend URL for live transactions. Keep the `{restaurant_id}` and `{order_id}` placeholders so the customer returns to the order page. The customer tracking token is stored locally before redirect and is deliberately not exposed to PhonePe in the return URL. Use PhonePe sandbox credentials and test payments before enabling production credentials.

The current order and payment repositories are in-memory development repositories. Persist orders, customer session tokens, checkout URLs, and payment attempts in the production database before deploying this flow to multiple workers or relying on data across restarts. A live PhonePe transaction cannot be tested until valid merchant credentials and a reachable configured redirect URL are provisioned.

Official guide: [PhonePe Standard Checkout API integration](https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-integration-website).

---

## 4. Running the Test Suite

Execute all 52 unit tests across all 9 backend phases:

```bash
python3 -m unittest discover -s backend/app/tests -p "test_*.py"
```

Or using pytest:
```bash
pytest backend/app/tests -v
```

---

## 5. Docker Deployment

### Run with Docker Compose (PostgreSQL + FastAPI):
```bash
docker compose -f backend/docker-compose.yml up --build -d
```

### Run standalone container:
```bash
docker build -t vsw-backend backend/
docker run -p 8080:8080 vsw-backend
```
