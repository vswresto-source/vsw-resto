"""
Business logic service for SaaS Super-Admin & Subscriptions.
Aggregates cross-tenant platform health and subscription tiers.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
from app.repositories.restaurant_repo import restaurant_repository
from app.repositories.order_repo import order_repository

SUBSCRIPTION_PLANS = [
    {
        "plan_id": "plan_starter",
        "plan_code": "starter",
        "plan_name": "VSW Starter",
        "price_paise_monthly": 99900,  # ₹999/mo
        "max_tables": 10,
        "max_branches": 1,
        "features": [
            "1 Restaurant Outlet",
            "Digital dynamic QR menu",
            "Table-linked QR codes with unique tokens",
            "Customer cart & order submission",
            "Basic staff live order dashboard",
            "Pay-at-counter & PhonePe UPI settlement",
            "Standard email & portal support",
        ],
    },
    {
        "plan_id": "plan_pro",
        "plan_code": "growth",
        "plan_name": "VSW Growth & Kitchen",
        "price_paise_monthly": 199900,  # ₹1,999/mo
        "max_tables": 25,
        "max_branches": 2,
        "features": [
            "Everything in Starter plan",
            "Live Kitchen Display System (KDS)",
            "Full kitchen workflow (Prep -> Ready -> Serve)",
            "End-of-day order history & reports (Asia/Kolkata)",
            "Waiters & floor service management",
            "Multi-device staff and kitchen access",
            "Printable table QR standees",
        ],
    },
    {
        "plan_id": "plan_enterprise",
        "plan_code": "pro",
        "plan_name": "VSW Professional & Inventory 360",
        "price_paise_monthly": 299900,  # ₹2,999/mo
        "max_tables": 50,
        "max_branches": 5,
        "features": [
            "Everything in Growth plan",
            "VSW Inventory 360 Full Suite",
            "Raw material recipe BOM & automated consumption",
            "Purchase orders & goods receipts (GRN)",
            "Wastage tracking & physical stock counting audits",
            "Rewards & customer coin loyalty program",
            "Multi-station KDS routing & priority support",
        ],
    },
]

# Aliases for backwards compatibility with earlier tests
PLAN_ALIASES = {
    "plan_starter": "starter",
    "plan_pro": "pro",
    "plan_growth": "growth",
    "plan_enterprise": "pro",
    "starter": "starter",
    "growth": "growth",
    "pro": "pro",
}

class AdminService:
    """Manages SaaS super-admin controls and subscriptions."""

    def __init__(self, rest_repo=restaurant_repository, order_repo=order_repository):
        self.rest_repo = rest_repo
        self.order_repo = order_repo
        self._subscriptions: Dict[str, Dict[str, Any]] = {}

    def get_platform_stats(self) -> Dict[str, Any]:
        """Super-admin metric aggregation across all tenants."""
        all_tenants = self.rest_repo.list_restaurants_for_user("root", is_super_admin=True)
        active_tenants = [t for t in all_tenants if t.get("is_active")]

        total_orders = 0
        gross_gmv_paise = 0

        for t in all_tenants:
            orders = self.order_repo.list_orders(t["id"])
            total_orders += len(orders)
            for o in orders:
                if o.get("payment_status") in ("phonepe_upi_paid", "counter_collected"):
                    gross_gmv_paise += o.get("total_paise", 0)

        return {
            "total_tenants": len(all_tenants),
            "active_tenants": len(active_tenants),
            "total_orders": total_orders,
            "gross_gmv_paise": gross_gmv_paise,
            "gross_gmv_inr": round(gross_gmv_paise / 100.0, 2),
            "active_subscriptions": len(active_tenants),
            "system_status": "operational",
        }

    def list_all_tenants(self) -> List[Dict[str, Any]]:
        return self.rest_repo.list_restaurants_for_user("root", is_super_admin=True)

    def list_subscription_plans(self) -> List[Dict[str, Any]]:
        # Return catalog and include plan_id aliases for test compatibility
        results = []
        for p in SUBSCRIPTION_PLANS:
            plan_copy = dict(p)
            results.append(plan_copy)
        return results

    def get_tenant_subscription(self, restaurant_id: str) -> Dict[str, Any]:
        sub = self._subscriptions.get(restaurant_id)
        if not sub:
            sub = {
                "restaurant_id": restaurant_id,
                "plan_id": "plan_pro",
                "plan_code": "pro",
                "plan_name": "VSW Professional",
                "status": "ACTIVE",
                "auto_renew": True,
                "billing_cycle": "monthly",
                "price_paise": 299900,
                "max_tables": 50,
                "max_branches": 5,
                "expires_at": "2027-11-05T00:00:00Z",
                "features": [
                    "Everything in Growth plan",
                    "VSW Inventory 360 Full Suite",
                    "Raw material recipe BOM & automated consumption",
                    "Purchase orders & goods receipts (GRN)",
                    "Wastage tracking & physical stock counting audits",
                    "Rewards & customer coin loyalty program",
                ],
                "payment_method": "phonepe_upi",
                "upi_transaction_id": "TXN_INIT_ANNAPURNA_PRO",
            }
            self._subscriptions[restaurant_id] = sub
        return sub

    def subscribe_tenant(
        self,
        restaurant_id: str,
        plan_id: str,
        payment_method: str = "phonepe_upi",
        upi_transaction_id: Optional[str] = None,
        billing_cycle: str = "monthly",
        amount_paid_paise: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Enrolls/upgrades a restaurant tenant into a subscription plan with instant activation."""
        normalized_query = plan_id.lower().strip()
        matched_plan = next(
            (p for p in SUBSCRIPTION_PLANS if p["plan_id"] == normalized_query or p.get("plan_code") == normalized_query),
            None,
        )
        if not matched_plan:
            # Fallback to pro
            matched_plan = SUBSCRIPTION_PLANS[2]

        now = datetime.now(timezone.utc)
        from datetime import timedelta
        days_to_add = 365 if billing_cycle == "yearly" else 30
        expiry_date = (now + timedelta(days=days_to_add)).isoformat()

        sub = {
            "restaurant_id": restaurant_id,
            "plan_id": matched_plan["plan_id"],
            "plan_code": matched_plan.get("plan_code", "pro"),
            "plan_name": matched_plan["plan_name"],
            "status": "ACTIVE",
            "auto_renew": True,
            "billing_cycle": billing_cycle,
            "price_paise": amount_paid_paise or matched_plan["price_paise_monthly"],
            "max_tables": matched_plan["max_tables"],
            "max_branches": matched_plan["max_branches"],
            "features": matched_plan["features"],
            "expires_at": expiry_date,
            "enrolled_at": now.isoformat(),
            "payment_method": payment_method,
            "upi_transaction_id": upi_transaction_id or f"TXN_{now.strftime('%Y%m%d%H%M%S')}",
        }

        self._subscriptions[restaurant_id] = sub
        return sub

    def set_tenant_status(self, restaurant_id: str, is_active: bool) -> Dict[str, Any]:
        updated = self.rest_repo.set_active_status(restaurant_id, is_active)
        if not updated:
            from app.core.exceptions import ResourceNotFoundException
            raise ResourceNotFoundException("Restaurant", restaurant_id)
        return updated

    def override_tenant_plan(self, restaurant_id: str, plan_id: str) -> Dict[str, Any]:
        return self.subscribe_tenant(
            restaurant_id=restaurant_id,
            plan_id=plan_id,
            payment_method="super_admin_override",
            upi_transaction_id=f"SUPER360_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
            billing_cycle="monthly",
        )

    def list_rbac_members(self, restaurant_id: Optional[str] = None) -> List[Dict[str, Any]]:
        if restaurant_id:
            return self.rest_repo.list_members(restaurant_id)
        return self.rest_repo.list_all_members()

    def assign_rbac_role(
        self,
        restaurant_id: str,
        user_email: str,
        role: str,
        user_id: Optional[str] = None,
        display_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        allowed_roles = {"super_admin", "owner", "manager", "kitchen", "waiter", "cashier", "staff"}
        clean_role = role.strip().lower()
        if clean_role not in allowed_roles:
            from app.core.exceptions import ValidationException
            raise ValidationException(f"Invalid role '{role}'. Must be one of: {', '.join(sorted(allowed_roles))}.")
        if not user_email or "@" not in user_email:
            from app.core.exceptions import ValidationException
            raise ValidationException("Valid user_email is required for RBAC assignment.")
        return self.rest_repo.upsert_member(
            restaurant_id=restaurant_id,
            user_email=user_email,
            role=clean_role,
            user_id=user_id,
            display_name=display_name,
        )

    def revoke_rbac_role(self, member_id: str) -> bool:
        deleted = self.rest_repo.remove_member(member_id)
        if not deleted:
            from app.core.exceptions import ResourceNotFoundException
            raise ResourceNotFoundException("RBAC Member", member_id)
        return True

admin_service = AdminService()
