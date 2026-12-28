"""
Business logic service for Restaurant and Branch management.
Enforces multi-tenant ownership and validation.
"""

import re
from typing import List, Dict, Any, Optional
from app.repositories.restaurant_repo import restaurant_repository, DEMO_RESTAURANT_ID
from app.core.exceptions import ResourceNotFoundException, ValidationException, TenantMismatchException
from app.integrations.firebase_firestore import get_firestore_client

class RestaurantService:
    """Manages restaurant business rules and branch isolation."""

    def __init__(self, repo=restaurant_repository):
        self.repo = repo

    def _validate_restaurant_payload(self, data: Dict[str, Any]) -> None:
        name = str(data.get("name") or "").strip()
        phone = str(data.get("phone") or "").strip()
        address = str(data.get("address") or "").strip()
        city = str(data.get("city") or "").strip()
        state = str(data.get("state") or "").strip()
        pin_code = str(data.get("pin_code") or "").strip()

        if not name or len(name) > 100:
            raise ValidationException("Restaurant name is required (1-100 characters).")
        if not phone:
            raise ValidationException("Restaurant phone number is required.")
        digits = re.sub(r"\D", "", phone)
        if len(digits) < 10:
            raise ValidationException("Please provide a valid 10-digit Indian contact phone number.")
        if not address:
            raise ValidationException("Restaurant physical address is required.")
        if not city or not state:
            raise ValidationException("City and state are required.")
        if not pin_code or not re.match(r"^[1-9][0-9]{5}$", pin_code):
            raise ValidationException("Please provide a valid 6-digit Indian PIN code.")

        policy = data.get("payment_policy") or "hybrid"
        if policy not in ("prepaid", "postpaid", "hybrid"):
            raise ValidationException("payment_policy must be 'prepaid', 'postpaid', or 'hybrid'.")

        currency = data.get("currency") or "INR"
        if currency != "INR":
            raise ValidationException("Only INR currency is supported for Indian outlets.")

        rest_id = data.get("id")
        if rest_id:
            if not re.match(r"^[a-zA-Z0-9_\-]{3,128}$", str(rest_id)):
                raise ValidationException("Restaurant ID must be 3-128 alphanumeric, hyphen, or underscore characters.")

    def list_restaurants_for_user(self, user_id: str, is_super_admin: bool = False) -> List[Dict[str, Any]]:
        return self.repo.list_restaurants_for_user(user_id=user_id, is_super_admin=is_super_admin)

    def get_restaurant(self, restaurant_id: str) -> Dict[str, Any]:
        restaurant = self.repo.get_by_id(restaurant_id)
        if not restaurant:
            raise ResourceNotFoundException("Restaurant", restaurant_id)
        # Attach branches
        restaurant_copy = dict(restaurant)
        restaurant_copy["branches"] = self.repo.list_branches(restaurant_id)
        return restaurant_copy

    def get_public_restaurant(self, restaurant_id: str) -> Dict[str, Any]:
        restaurant = self.repo.get_by_id(restaurant_id)
        if not restaurant:
            db = get_firestore_client()
            if db is not None:
                snapshot = db.collection("restaurants").document(restaurant_id).get()
                if snapshot.exists:
                    data = snapshot.to_dict() or {}
                    restaurant = self.repo.cache_verified_firestore_record({
                        "id": snapshot.id,
                        "name": data.get("name", ""),
                        "tagline": data.get("tagline"),
                        "owner_id": data.get("ownerId"),
                        "owner_email": data.get("ownerEmail"),
                        "phone": data.get("phone"),
                        "address": data.get("address"),
                        "city": data.get("city"),
                        "state": data.get("state"),
                        "pin_code": data.get("pinCode"),
                        "currency": data.get("currency", "INR"),
                        "gst_percentage": float(data.get("gstPercentage", 5.0)),
                        "cuisine_type": data.get("cuisineType"),
                        "outlet_type": data.get("outletType"),
                        "phonepe_upi_vpa": data.get("phonePeUpiVpa"),
                        "phonepe_merchant_id": data.get("phonePeMerchantId"),
                        "payment_policy": data.get("paymentPolicy", "hybrid"),
                        "enable_waiter_calling": data.get("enableWaiterCalling", True),
                        "is_active": data.get("isActive") is True,
                        "is_demo": bool(data.get("isDemo", False)),
                    })
        if not restaurant or not restaurant.get("is_active", False):
            raise ResourceNotFoundException("Restaurant", restaurant_id)
        return restaurant

    def create_restaurant(self, data: Dict[str, Any], owner_id: str, owner_email: str) -> Dict[str, Any]:
        if not data.get("name") or not data.get("phone") or not data.get("address"):
            raise ValidationException("Restaurant name, phone number, and physical address are required.")
        if data.get("id") and self.repo.get_by_id(data["id"]):
            existing = self.repo.get_by_id(data["id"])
            if existing and existing.get("owner_id") != owner_id:
                raise ValidationException(f"Restaurant ID '{data['id']}' is already registered.")
            return existing  # Idempotent replay for same owner
        return self.repo.create(data, owner_id=owner_id, owner_email=owner_email)

    def register_restaurant(self, data: Dict[str, Any], owner_id: str, owner_email: str) -> Dict[str, Any]:
        """
        Complete restaurant registration onboarding:
        1. Validates restaurant details, Indian phone/PIN, currency=INR, payment_policy
        2. Creates restaurant tenant + default main branch + owner membership
        3. Seeds starter dining tables with cryptographic QR tokens
        4. Seeds starter menu categories if requested
        5. Initializes subscription plan (starter/growth/pro)
        """
        normalized = dict(data)
        if not normalized.get("address") and normalized.get("city"):
            normalized["address"] = f"{normalized.get('city')}, {normalized.get('state', 'India')}"
        self._validate_restaurant_payload(normalized)

        existing = self.repo.get_by_id(normalized["id"]) if normalized.get("id") else None
        if existing:
            if existing.get("owner_id") != owner_id:
                raise ValidationException(f"Restaurant ID '{normalized['id']}' is already registered.")
            created = existing
        else:
            created = self.repo.create(normalized, owner_id=owner_id, owner_email=owner_email)

        rest_id = created["id"]
        branches = self.repo.list_branches(rest_id)
        main_branch = branches[0] if branches else self.repo.create_branch(rest_id, {
            "name": f"{created['name']} Main Branch",
            "branch_code": "HQ-01",
            "phone": created["phone"],
            "address": created["address"],
            "is_main_branch": True,
        })

        # Seed starter tables if requested
        from app.repositories.table_repo import table_repository
        existing_tables = table_repository.list_tables(rest_id)
        table_count = max(1, min(int(normalized.get("table_count", 4)), 50))
        if not existing_tables:
            for idx in range(1, table_count + 1):
                table_repository.create({
                    "restaurant_id": rest_id,
                    "branch_id": main_branch["id"],
                    "table_number": f"Table {idx}",
                    "capacity": 4,
                    "section": "Main Dining Hall",
                })
        seeded_tables_count = len(table_repository.list_tables(rest_id))

        # Seed starter categories if requested
        from app.repositories.menu_repo import menu_repository
        existing_cats = menu_repository.list_categories(rest_id)
        if normalized.get("seed_starter_menu", True) and not existing_cats:
            starter_cats = [
                ("Starters & Snacks", "Appetizers, chaat, and quick bites", 1),
                ("Main Course", "Signature curries, meals, and specials", 2),
                ("Breads & Rice", "Fresh rotis, naans, biryanis, and bowls", 3),
                ("Beverages & Desserts", "Refreshing drinks, tea/coffee, and sweets", 4),
            ]
            for cat_name, cat_desc, order in starter_cats:
                menu_repository.create_category({
                    "restaurant_id": rest_id,
                    "name": cat_name,
                    "description": cat_desc,
                    "sort_order": order,
                })
        seeded_categories_count = len(menu_repository.list_categories(rest_id))

        # Initialize subscription plan
        from app.services.admin_service import admin_service
        plan_id = str(normalized.get("plan_id") or "starter").lower().strip()
        if plan_id not in ("starter", "growth", "pro", "plan_starter", "plan_pro", "plan_enterprise"):
            plan_id = "starter"
        subscription = admin_service.subscribe_tenant(
            restaurant_id=rest_id,
            plan_id=plan_id,
            payment_method="trial_registration",
            upi_transaction_id=f"REG_{rest_id[-8:].upper()}",
            billing_cycle="monthly",
        )

        members = self.repo.list_members(rest_id)
        owner_member = members[0] if members else {
            "id": f"mem_{rest_id[-8:]}",
            "user_id": owner_id,
            "user_email": owner_email,
            "restaurant_id": rest_id,
            "role": "owner",
            "is_active": True,
        }

        return {
            "restaurant": self.get_restaurant(rest_id),
            "main_branch": main_branch,
            "subscription": subscription,
            "seeded_tables_count": seeded_tables_count,
            "seeded_categories_count": seeded_categories_count,
            "member": owner_member,
        }

    def update_restaurant(self, restaurant_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        existing = self.repo.get_by_id(restaurant_id)
        if not existing:
            raise ResourceNotFoundException("Restaurant", restaurant_id)
        
        # Validate payment policy if provided
        policy = updates.get("payment_policy")
        if policy and policy not in ("prepaid", "postpaid", "hybrid"):
            raise ValidationException("payment_policy must be 'prepaid', 'postpaid', or 'hybrid'.")

        updated = self.repo.update(restaurant_id, updates)
        return updated

    def list_branches(self, restaurant_id: str) -> List[Dict[str, Any]]:
        self.get_restaurant(restaurant_id) # validates restaurant existence
        return self.repo.list_branches(restaurant_id)

    def create_branch(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        self.get_restaurant(restaurant_id)
        if not data.get("name") or not data.get("branch_code"):
            raise ValidationException("Branch name and branch_code are required.")
        return self.repo.create_branch(restaurant_id, data)

restaurant_service = RestaurantService()
