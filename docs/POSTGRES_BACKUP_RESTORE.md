# VSW Restaurant OS — PostgreSQL Backup & Restore Runbook

PostgreSQL is the operational system of record for VSW Restaurant OS (`users`, `user_sessions`, `roles`, `permissions`, `audit_logs`, `restaurants`, `branches`, `restaurant_members`, `restaurant_settings`, `orders`, `payments`, and `inventory_*`). All monetary values are stored in integer **paise** (`INR`) and timestamps in `TIMESTAMPTZ` (`UTC` / `Asia/Kolkata` presentation).

---

## 1. Prerequisites

- PostgreSQL 15+ client tools (`pg_dump`, `pg_restore`, `psql`)
- Valid `DATABASE_URL` pointing to the target PostgreSQL instance
- Alembic installed inside `backend/.venv`

Before deploying schema changes to an existing database, apply migrations cleanly:

```bash
cd backend
.venv/bin/alembic upgrade head
```

---

## 2. Logical Backup Procedure (`pg_dump`)

Create compressed custom-format dumps (`-Fc`) with consistent snapshot isolation:

```bash
export BACKUP_DIR="/var/backups/vsw-postgres"
export TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  --verbose \
  --dbname="$DATABASE_URL" \
  --file="$BACKUP_DIR/vsw_restaurant_os_${TIMESTAMP}.dump"
```

Verify the backup archive integrity immediately:

```bash
pg_restore --list "$BACKUP_DIR/vsw_restaurant_os_${TIMESTAMP}.dump" > /dev/null
```

---

## 3. Encrypted Off-Site Retention Policy

- **Frequency**: Daily automated full logical backup at `02:00 IST` (`20:30 UTC`), plus PITR (WAL archiving / managed Cloud SQL automated backups) for production.
- **Encryption**: Encrypt dump files at rest before uploading off-site (e.g., KMS / AES-256 SSE on GCS/S3).
- **Retention**:
  - Daily dumps: 14 days
  - Weekly dumps: 8 weeks
  - Monthly dumps: 12 months
- **Secret Hygiene**: Never commit `.dump` files or connection URIs containing database credentials into Git.

---

## 4. Point-in-Time / Logical Restore Procedure (`pg_restore`)

> Always restore into a **clean target database** or staging verification database first. Never run destructive restores against production without maintenance lock and pre-restore snapshot.

```bash
# 1. Create clean target database
createdb -h localhost -U postgres vsw_restaurant_os_restore

# 2. Restore archive cleanly
pg_restore \
  --no-owner \
  --no-privileges \
  --clean \
  --if-exists \
  --single-transaction \
  --dbname="postgresql://vsw_user@localhost:5432/vsw_restaurant_os_restore" \
  "$BACKUP_DIR/vsw_restaurant_os_${TIMESTAMP}.dump"

# 3. Verify Alembic revision matches head
cd backend
DATABASE_URL="postgresql+psycopg2://vsw_user@localhost:5432/vsw_restaurant_os_restore" \
  .venv/bin/alembic current
```

---

## 5. Post-Restore Verification Checklist

Run read-only integrity checks before switching traffic:

```sql
SELECT COUNT(*) AS users_count FROM users;
SELECT COUNT(*) AS restaurants_count FROM restaurants WHERE is_deleted = FALSE;
SELECT COUNT(*) AS branches_count FROM branches WHERE is_deleted = FALSE;
SELECT COUNT(*) AS orders_count FROM orders;
SELECT version_num FROM alembic_version;
```

Confirm:
1. `alembic_version` equals `002_stage1_auth_and_tenancy`.
2. Application health probe `GET /api/v1/health` returns `"database": {"status": "connected", "dialect": "postgresql"}`.
3. Recent audit log rows in `audit_logs` are readable and intact.
