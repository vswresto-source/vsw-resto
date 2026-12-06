"""
Supplier Management Service for VSW Inventory 360.
Handles vendor registration, GSTIN, credit terms, and contracted item pricing catalog.
"""

from typing import List, Dict, Any, Optional
import uuid
from datetime import datetime, timezone
from app.core.exceptions import ResourceNotFoundException, ValidationException

class SupplierService:
    """Manages supplier profiles, credit terms, and contracted material pricing."""

    def __init__(self):
        self._suppliers: Dict[str, Dict[str, Any]] = {}
        self._supplier_items: Dict[str, Dict[str, Any]] = {} # id -> mapping
        self._seed_demo_suppliers()

    def _seed_demo_suppliers(self):
        demo_rest = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        suppliers = [
            ("sup_amul", "Amul Dairy Wholesaler", "Mr. Ramesh Joshi", "+91 98450 11223", "orders@amuldairy.in", "29AAAAA0000A1Z5", "Dairy & Cheese", "Net 15", 15),
            ("sup_punjab_agro", "Punjab Agro Supply", "Sardar Harpreet Singh", "+91 98450 22334", "sales@punjabagro.com", "29BBBBB1111B1Z6", "Grains & Pulses", "Net 30", 30),
            ("sup_fortune", "Fortune Oils Agency", "Deepak Bansal", "+91 98450 33445", "supply@fortuneoils.in", "29CCCCC2222C1Z7", "Oils & Ghee", "Cash on Delivery", 0),
            ("sup_bangalore_flour", "Bangalore Flour Mills", "K. Narayana Rao", "+91 98450 44556", "billing@blrflour.com", "29DDDDD3333D1Z8", "Flour & Grains", "Net 15", 15),
        ]

        for sid, name, contact, phone, email, gstin, cat, terms, credit in suppliers:
            self._suppliers[sid] = {
                "id": sid,
                "restaurant_id": demo_rest,
                "name": name,
                "contact_person": contact,
                "phone": phone,
                "email": email,
                "address": "APMC Yard Market, Yeshwanthpur, Bengaluru",
                "gstin": gstin,
                "category": cat,
                "payment_terms": terms,
                "credit_period_days": credit,
                "bank_details": "HDFC Bank - A/C: 50200012345678, IFSC: HDFC0000128",
                "is_active": True,
                "created_at": now,
            }

        # Seed some contracted supplier items
        # inv_paneer from Amul
        self._supplier_items["si_1"] = {
            "id": "si_1",
            "supplier_id": "sup_amul",
            "material_id": "inv_paneer",
            "supplier_part_code": "AMUL-PAN-BULK",
            "unit_price_paise": 32000, # ₹320.00 / kg
            "minimum_order_quantity": 5.0,
            "lead_time_days": 1,
            "is_preferred": True,
            "material_name": "Fresh Malai Paneer",
            "supplier_name": "Amul Dairy Wholesaler",
        }

    def list_suppliers(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        results = [
            s for s in self._suppliers.values()
            if s.get("restaurant_id") == restaurant_id and (not active_only or s.get("is_active"))
        ]
        return sorted(results, key=lambda x: x["name"])

    def get_supplier(self, supplier_id: str) -> Dict[str, Any]:
        sup = self._suppliers.get(supplier_id)
        if not sup:
            raise ResourceNotFoundException("Supplier", supplier_id)
        return sup

    def create_supplier(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        name = data.get("name", "").strip()
        phone = data.get("phone", "").strip()
        if not name:
            raise ValidationException("Supplier name is required.")
        if not phone:
            raise ValidationException("Supplier phone is required.")

        sid = data.get("id") or f"sup_{uuid.uuid4().hex[:8]}"
        record = {
            "id": sid,
            "restaurant_id": restaurant_id,
            "name": name,
            "contact_person": data.get("contact_person"),
            "phone": phone,
            "email": data.get("email"),
            "address": data.get("address"),
            "gstin": data.get("gstin"),
            "category": data.get("category", "General Provisions"),
            "payment_terms": data.get("payment_terms", "Net 15"),
            "credit_period_days": int(data.get("credit_period_days", 15)),
            "bank_details": data.get("bank_details"),
            "is_active": bool(data.get("is_active", True)),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._suppliers[sid] = record
        return record

    def update_supplier(self, supplier_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        sup = self.get_supplier(supplier_id)
        for k, v in updates.items():
            if k not in ("id", "restaurant_id", "created_at") and v is not None:
                sup[k] = v
        return sup

    def delete_supplier(self, supplier_id: str) -> bool:
        sup = self.get_supplier(supplier_id)
        sup["is_active"] = False
        return True

    def map_supplier_item(
        self,
        supplier_id: str,
        material_id: str,
        unit_price_paise: int,
        moq: float = 1.0,
        lead_time_days: int = 1,
        is_preferred: bool = False,
        supplier_part_code: Optional[str] = None,
        material_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        supplier = self.get_supplier(supplier_id)
        if unit_price_paise <= 0:
            raise ValidationException("unit_price_paise must be greater than zero.")

        # If setting as preferred, unset previous preferred for this material
        if is_preferred:
            for it in self._supplier_items.values():
                if it.get("material_id") == material_id:
                    it["is_preferred"] = False

        map_id = f"si_{uuid.uuid4().hex[:8]}"
        record = {
            "id": map_id,
            "supplier_id": supplier_id,
            "supplier_name": supplier["name"],
            "material_id": material_id,
            "material_name": material_name,
            "supplier_part_code": supplier_part_code,
            "unit_price_paise": int(unit_price_paise),
            "minimum_order_quantity": float(moq),
            "lead_time_days": int(lead_time_days),
            "is_preferred": is_preferred,
        }
        self._supplier_items[map_id] = record
        return record

    def list_supplier_items(self, supplier_id: Optional[str] = None, material_id: Optional[str] = None) -> List[Dict[str, Any]]:
        results = []
        for it in self._supplier_items.values():
            if supplier_id and it.get("supplier_id") != supplier_id:
                continue
            if material_id and it.get("material_id") != material_id:
                continue
            results.append(it)
        return results

supplier_service = SupplierService()
