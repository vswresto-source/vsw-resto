"""
Repository for Customer Directory, Dine-In Visits, and Lifetime Spend.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class CustomerRepository:
    """Manages customer records and visit statistics."""

    def __init__(self):
        self._customers: Dict[str, Dict[str, Any]] = {}
        self._seed_demo_customers()

    def _seed_demo_customers(self):
        demo_rest_id = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        customers = [
            ("cust_1", "+91 98765 00001", "Rahul Sharma", "rahul.s@example.com", 12, 1845000, "Mysore Masala Dosa, Mango Lassi"),
            ("cust_2", "+91 98765 00002", "Pooja Verma", "pooja.v@example.com", 7, 985000, "Paneer Butter Masala, Butter Garlic Naan"),
            ("cust_3", "+91 98765 00003", "Vikram Malhotra", "vikram.m@example.com", 4, 620000, "Hyderabadi Veg Dum Biryani"),
        ]

        for cid, phone, name, email, visits, spend_paise, favs in customers:
            clean_phone = self._normalize_phone(phone)
            self._customers[cid] = {
                "id": cid,
                "restaurant_id": demo_rest_id,
                "phone": clean_phone,
                "name": name,
                "email": email,
                "total_visits": visits,
                "lifetime_spend_paise": spend_paise,
                "lifetime_spend_inr": spend_paise / 100.0,
                "favorite_dishes": favs,
                "last_visit_at": now,
                "created_at": now,
            }

    @staticmethod
    def _normalize_phone(phone: str) -> str:
        digits = "".join(ch for ch in phone if ch.isdigit())
        if digits.startswith("91") and len(digits) == 12:
            return f"+91 {digits[2:7]} {digits[7:]}"
        if len(digits) == 10:
            return f"+91 {digits[:5]} {digits[5:]}"
        return phone.strip()

    def list_customers(self, restaurant_id: str) -> List[Dict[str, Any]]:
        custs = [c for c in self._customers.values() if c.get("restaurant_id") == restaurant_id]
        return sorted(custs, key=lambda x: x.get("total_visits", 0), reverse=True)

    def get_by_id(self, customer_id: str) -> Optional[Dict[str, Any]]:
        return self._customers.get(customer_id)

    def get_by_phone(self, restaurant_id: str, phone: str) -> Optional[Dict[str, Any]]:
        normalized = self._normalize_phone(phone)
        for c in self._customers.values():
            if c.get("restaurant_id") == restaurant_id and c.get("phone") == normalized:
                return c
        return None

    def find_or_create(self, restaurant_id: str, phone: str, name: Optional[str] = None) -> Dict[str, Any]:
        existing = self.get_by_phone(restaurant_id, phone)
        if existing:
            if name and not existing.get("name"):
                existing["name"] = name.strip()
            return existing

        cid = f"cust_{uuid.uuid4().hex[:8]}"
        normalized = self._normalize_phone(phone)
        now = datetime.now(timezone.utc).isoformat()
        record = {
            "id": cid,
            "restaurant_id": restaurant_id,
            "phone": normalized,
            "name": name.strip() if name else None,
            "email": None,
            "total_visits": 1,
            "lifetime_spend_paise": 0,
            "lifetime_spend_inr": 0.0,
            "favorite_dishes": None,
            "last_visit_at": now,
            "created_at": now,
        }
        self._customers[cid] = record
        return record

    def record_visit_and_spend(self, restaurant_id: str, phone: str, spend_paise: int, dish_names: Optional[List[str]] = None) -> Dict[str, Any]:
        cust = self.find_or_create(restaurant_id, phone)
        cust["total_visits"] = cust.get("total_visits", 0) + 1
        cust["lifetime_spend_paise"] = cust.get("lifetime_spend_paise", 0) + int(spend_paise)
        cust["lifetime_spend_inr"] = cust["lifetime_spend_paise"] / 100.0
        cust["last_visit_at"] = datetime.now(timezone.utc).isoformat()

        if dish_names:
            curr_favs = cust.get("favorite_dishes") or ""
            fav_set = set(curr_favs.split(", ")) if curr_favs else set()
            for d in dish_names:
                if d and d.strip():
                    fav_set.add(d.strip())
            cust["favorite_dishes"] = ", ".join(list(fav_set)[:5])

        return cust

# Global singleton repository
customer_repository = CustomerRepository()
