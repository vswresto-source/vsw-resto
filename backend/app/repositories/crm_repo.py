"""
Repository for CRM Promo Codes and Customer Discount Rules.
Enforces integer paise arithmetic for all discount calculations.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class CRMRepository:
    """Manages promo codes and discount calculations."""

    def __init__(self):
        self._promos: Dict[str, Dict[str, Any]] = {}
        self._seed_demo_promos()

    def _seed_demo_promos(self):
        demo_rest_id = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        promos = [
            ("promo_1", "VSWFEAST", "20% off on festive family orders above ₹400 (max ₹150)", "percentage", 20, 40000, 15000, 500, 42),
            ("promo_2", "WELCOME50", "Flat ₹50 discount on your first table order above ₹250", "flat_paise", 5000, 25000, 5000, None, 18),
            ("promo_3", "CHAI10", "10% off breakfast & evening snacks", "percentage", 10, 10000, 3000, 200, 11),
        ]

        for pid, code, desc, dtype, dval, min_paise, max_paise, limit, used in promos:
            self._promos[pid] = {
                "id": pid,
                "restaurant_id": demo_rest_id,
                "code": code.upper(),
                "description": desc,
                "discount_type": dtype,
                "discount_value": dval,
                "min_order_paise": min_paise,
                "max_discount_paise": max_paise,
                "usage_limit": limit,
                "times_used": used,
                "is_active": True,
                "created_at": now,
            }

    def list_promos(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        promos = [
            p for p in self._promos.values()
            if p.get("restaurant_id") == restaurant_id and (not active_only or p.get("is_active"))
        ]
        return sorted(promos, key=lambda x: x.get("code", ""))

    def get_by_code(self, restaurant_id: str, code: str) -> Optional[Dict[str, Any]]:
        clean_code = code.strip().upper()
        for p in self._promos.values():
            if p.get("restaurant_id") == restaurant_id and p.get("code") == clean_code:
                return p
        return None

    def create_promo(self, data: Dict[str, Any]) -> Dict[str, Any]:
        pid = data.get("id") or f"promo_{uuid.uuid4().hex[:8]}"
        clean_code = data["code"].strip().upper()

        record = {
            "id": pid,
            "restaurant_id": data["restaurant_id"],
            "code": clean_code,
            "description": data.get("description"),
            "discount_type": data.get("discount_type", "percentage"),
            "discount_value": int(data["discount_value"]),
            "min_order_paise": int(data.get("min_order_paise", 0)),
            "max_discount_paise": int(data["max_discount_paise"]) if data.get("max_discount_paise") is not None else None,
            "usage_limit": int(data["usage_limit"]) if data.get("usage_limit") is not None else None,
            "times_used": 0,
            "is_active": bool(data.get("is_active", True)),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._promos[pid] = record
        return record

    def increment_usage(self, promo_id: str) -> Optional[Dict[str, Any]]:
        record = self._promos.get(promo_id)
        if record:
            record["times_used"] = record.get("times_used", 0) + 1
        return record

# Global singleton repository
crm_repository = CRMRepository()
