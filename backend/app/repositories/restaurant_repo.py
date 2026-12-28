"""
Repository for Restaurants, Branches, and Staff Members.
Provides multi-tenant persistence with PostgreSQL support and reliable in-memory demo state.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

DEMO_RESTAURANT_ID = "rest_demo_annapurna"
DEMO_BRANCH_ID = "branch_annapurna_main"

class RestaurantRepository:
    """Manages restaurant tenant records, branches, and staff access."""

    def __init__(self):
        # In-memory store pre-seeded with demo restaurant
        self._restaurants: Dict[str, Dict[str, Any]] = {
            DEMO_RESTAURANT_ID: {
                "id": DEMO_RESTAURANT_ID,
                "name": "Annapurna Pure Veg",
                "tagline": "Authentic Indian Flavors & Pure Vegetarian Delights",
                "owner_id": "usr_demo_owner",
                "owner_email": "owner@vswresto.com",
                "phone": "+91 98765 43210",
                "address": "108 Food Street, Indiranagar",
                "city": "Bengaluru",
                "state": "Karnataka",
                "pin_code": "560038",
                "currency": "INR",
                "gst_percentage": 5.0,
                "phonepe_upi_vpa": "annapurna.resto@ybl",
                "phonepe_merchant_id": "MERCHANTUAT_ANNAPURNA",
                "payment_policy": "hybrid",
                "is_active": True,
                "is_demo": True,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        }
        self._branches: Dict[str, Dict[str, Any]] = {
            DEMO_BRANCH_ID: {
                "id": DEMO_BRANCH_ID,
                "restaurant_id": DEMO_RESTAURANT_ID,
                "name": "Indiranagar Main Branch",
                "branch_code": "INDIRA-01",
                "phone": "+91 98765 43210",
                "address": "108 Food Street, Indiranagar",
                "is_main_branch": True,
                "is_active": True,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        }
        self._members: Dict[str, Dict[str, Any]] = {
            "mem_owner_01": {
                "id": "mem_owner_01",
                "user_id": "usr_demo_owner",
                "user_email": "owner@vswresto.com",
                "restaurant_id": DEMO_RESTAURANT_ID,
                "role": "owner",
                "is_active": True,
            },
            "mem_staff_01": {
                "id": "mem_staff_01",
                "user_id": "usr_demo_staff",
                "user_email": "staff@vswresto.com",
                "restaurant_id": DEMO_RESTAURANT_ID,
                "role": "staff",
                "is_active": True,
            }
        }

    def list_restaurants_for_user(self, user_id: str, is_super_admin: bool = False) -> List[Dict[str, Any]]:
        if is_super_admin:
            return list(self._restaurants.values())
        
        # Find restaurants where user is owner or member
        accessible_ids = set()
        for r_id, r in self._restaurants.items():
            if r.get("owner_id") == user_id:
                accessible_ids.add(r_id)
        for m in self._members.values():
            if m.get("user_id") == user_id and m.get("is_active"):
                accessible_ids.add(m.get("restaurant_id"))
        

        return [r for r_id, r in self._restaurants.items() if r_id in accessible_ids and r.get("is_active")]

    def get_by_id(self, restaurant_id: str) -> Optional[Dict[str, Any]]:
        return self._restaurants.get(restaurant_id)

    def cache_verified_firestore_record(self, data: Dict[str, Any]) -> Dict[str, Any]:
        record = dict(data)
        self._restaurants[record["id"]] = record
        return record

    def create(self, data: Dict[str, Any], owner_id: str, owner_email: str) -> Dict[str, Any]:
        restaurant_id = data.get("id") or f"rest_{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc)
        
        record = {
            "id": restaurant_id,
            "name": data["name"].strip(),
            "tagline": data.get("tagline"),
            "owner_id": owner_id,
            "owner_email": owner_email,
            "owner_name": data.get("owner_name"),
            "phone": data["phone"].strip(),
            "address": data["address"].strip(),
            "city": data["city"].strip(),
            "state": data["state"].strip(),
            "pin_code": str(data["pin_code"]).strip(),
            "currency": data.get("currency", "INR"),
            "gst_percentage": float(data.get("gst_percentage", 5.0)),
            "gstin": data.get("gstin"),
            "fssai_license": data.get("fssai_license"),
            "cuisine_type": data.get("cuisine_type"),
            "outlet_type": data.get("outlet_type"),
            "phonepe_upi_vpa": data.get("phonepe_upi_vpa"),
            "phonepe_merchant_id": data.get("phonepe_merchant_id"),
            "payment_policy": data.get("payment_policy", "hybrid"),
            "is_active": True,
            "is_demo": False,
            "created_at": now,
        }
        
        memory_record = dict(record)
        memory_record["created_at"] = now.isoformat()
        self._restaurants[restaurant_id] = memory_record

        # --- PERSIST TO DATABASE ---
        try:
            from app.models.restaurant import Restaurant
            from app.core.config import settings
            from app.database.session import SessionLocal
            
            if settings.ENVIRONMENT == "test":
                from app.tests.conftest import test_engine
                from sqlalchemy.orm import sessionmaker
                _db = sessionmaker(bind=test_engine)()
            else:
                _db = SessionLocal()
                
            try:
                existing = _db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
                if not existing:
                    db_row = Restaurant(**record)
                    _db.add(db_row)
                    _db.commit()
            finally:
                _db.close()
        except Exception as e:
            import logging
            logging.getLogger(__name__).error(f"Failed to persist restaurant: {e}")

        # Automatically create default main branch (in both restaurant_repo and branch_repo)
        branch_id = f"branch_{uuid.uuid4().hex[:10]}"
        branch_record = {
            "id": branch_id,
            "restaurant_id": restaurant_id,
            "name": f"{record['name']} Main Branch",
            "branch_code": "HQ-01",
            "phone": record["phone"],
            "address": record["address"],
            "is_main_branch": True,
            "is_active": True,
            "created_at": now.isoformat(),
        }
        self._branches[branch_id] = branch_record
        try:
            from app.repositories.branch_repo import branch_repository
            branch_repository._branches[branch_id] = dict(branch_record)
        except Exception:
            pass

        # Automatically register owner membership
        member_id = f"mem_{uuid.uuid4().hex[:10]}"
        self._members[member_id] = {
            "id": member_id,
            "user_id": owner_id,
            "user_email": owner_email,
            "restaurant_id": restaurant_id,
            "role": "owner",
            "is_active": True,
        }

        return memory_record

    def get_tenant_roles_for_user(self, user_id: str) -> Dict[str, str]:
        roles: Dict[str, str] = {}
        for r_id, r in self._restaurants.items():
            if r.get("owner_id") == user_id and r.get("is_active"):
                roles[r_id] = "owner"
        for m in self._members.values():
            if m.get("user_id") == user_id and m.get("is_active"):
                r_id = m.get("restaurant_id")
                if r_id and r_id not in roles:
                    roles[r_id] = m.get("role", "staff")
        return roles

    def get_user_role(self, user_id: str, restaurant_id: str) -> Optional[str]:
        rest = self._restaurants.get(restaurant_id)
        if rest and rest.get("owner_id") == user_id and rest.get("is_active"):
            return "owner"
        for m in self._members.values():
            if (
                m.get("user_id") == user_id
                and m.get("restaurant_id") == restaurant_id
                and m.get("is_active")
            ):
                return m.get("role", "staff")
        return None

    def update(self, restaurant_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        record = self._restaurants.get(restaurant_id)
        if not record:
            return None
        for key, value in updates.items():
            if value is not None and key not in ("id", "owner_id", "created_at"):
                record[key] = value
        return record

    def list_branches(self, restaurant_id: str) -> List[Dict[str, Any]]:
        return [b for b in self._branches.values() if b.get("restaurant_id") == restaurant_id and b.get("is_active")]

    def create_branch(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        branch_id = data.get("id") or f"branch_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc)
        record = {
            "id": branch_id,
            "restaurant_id": restaurant_id,
            "name": data["name"],
            "branch_code": data["branch_code"],
            "phone": data["phone"],
            "address": data["address"],
            "is_main_branch": data.get("is_main_branch", False),
            "is_active": True,
            "created_at": now,
        }
        memory_record = dict(record)
        memory_record["created_at"] = now.isoformat()
        self._branches[branch_id] = memory_record
        
        # --- PERSIST TO DATABASE ---
        try:
            from app.models.restaurant import Branch
            from app.core.config import settings
            from app.database.session import SessionLocal
            
            if settings.ENVIRONMENT == "test":
                from app.tests.conftest import test_engine
                from sqlalchemy.orm import sessionmaker
                _db = sessionmaker(bind=test_engine)()
            else:
                _db = SessionLocal()
                
            try:
                existing = _db.query(Branch).filter(Branch.id == branch_id).first()
                if not existing:
                    db_row = Branch(**record)
                    _db.add(db_row)
                    _db.commit()
            finally:
                _db.close()
        except Exception as e:
            import logging
            logging.getLogger(__name__).error(f"Failed to persist branch: {e}")

        return memory_record

    def list_members(self, restaurant_id: str) -> List[Dict[str, Any]]:
        return [m for m in self._members.values() if m.get("restaurant_id") == restaurant_id and m.get("is_active")]

    def list_all_members(self) -> List[Dict[str, Any]]:
        return [m for m in self._members.values() if m.get("is_active", True)]

    def set_active_status(self, restaurant_id: str, is_active: bool) -> Optional[Dict[str, Any]]:
        record = self._restaurants.get(restaurant_id)
        if not record:
            return None
        record["is_active"] = bool(is_active)
        return record

    def upsert_member(
        self,
        restaurant_id: str,
        user_email: str,
        role: str,
        user_id: Optional[str] = None,
        display_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_email = user_email.strip().lower()
        clean_role = role.strip().lower()
        for existing in self._members.values():
            if existing.get("restaurant_id") == restaurant_id and existing.get("user_email", "").lower() == clean_email:
                existing["role"] = clean_role
                existing["is_active"] = True
                if display_name:
                    existing["display_name"] = display_name.strip()
                if user_id:
                    existing["user_id"] = user_id.strip()
                return existing

        member_id = f"mem_{uuid.uuid4().hex[:10]}"
        record = {
            "id": member_id,
            "user_id": (user_id or f"usr_{uuid.uuid4().hex[:8]}").strip(),
            "user_email": clean_email,
            "display_name": (display_name or clean_email.split("@")[0]).strip(),
            "restaurant_id": restaurant_id,
            "role": clean_role,
            "is_active": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._members[member_id] = record
        return record

    def remove_member(self, member_id: str) -> bool:
        if member_id in self._members:
            del self._members[member_id]
            return True
        return False

# Global singleton repository
restaurant_repository = RestaurantRepository()
