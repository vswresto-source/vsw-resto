"""
Repository for Kitchen Inventory, Categories, Raw Materials, Stock Movements, and Valuation.
Fully backward-compatible with Phase 8 tests while supporting complete Inventory 360 features.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any
from app.core.exceptions import ResourceNotFoundException, ValidationException

class InventoryRepository:
    """Manages raw kitchen ingredients, categories, and stock ledger movements."""

    def __init__(self):
        self._categories: Dict[str, Dict[str, Any]] = {}
        self._items: Dict[str, Dict[str, Any]] = {}
        self._adjustments: List[Dict[str, Any]] = []
        self._seed_demo_categories()
        self._seed_demo_inventory()

    def _seed_demo_categories(self):
        demo_rest = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        cats = [
            ("cat_dairy", "Dairy & Cheese", "Fresh milk, paneer, butter, cream, yogurt", 1),
            ("cat_grains", "Grains & Pulses", "Basmati rice, dals, pulses, flours", 2),
            ("cat_oils", "Oils & Ghee", "Cooking oils, desi ghee, mustard oil", 3),
            ("cat_spices", "Spices & Masalas", "Whole spices, garam masala, chili powder", 4),
            ("cat_produce", "Fresh Produce", "Tomatoes, onions, potatoes, ginger, coriander", 5),
            ("cat_packaging", "Packaging & Disposables", "Takeaway boxes, containers, paper bags", 6),
        ]

        for cid, name, desc, order in cats:
            self._categories[cid] = {
                "id": cid,
                "restaurant_id": demo_rest,
                "name": name,
                "description": desc,
                "sort_order": order,
                "is_active": True,
                "created_at": now,
            }

    def _seed_demo_inventory(self):
        demo_rest = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        # id, name, sku, cat_id, unit, purchase_unit, consumption_unit, stock, min_th, reorder, max_stk, cost_paise, supplier, location
        sample_items = [
            ("inv_paneer", "Fresh Malai Paneer", "RAW-PAN-01", "cat_dairy", "kg", "kg", "g", 18.5, 5.0, 10.0, 40.0, 32000, "Amul Dairy Wholesaler", "Walk-in Chiller"),
            ("inv_rice", "Aged Basmati Rice (Daawat)", "RAW-RIC-01", "cat_grains", "kg", "bag", "g", 45.0, 15.0, 25.0, 150.0, 11000, "Punjab Agro Supply", "Dry Grain Store"),
            ("inv_butter", "Yellow Table Butter", "RAW-BUT-01", "cat_dairy", "kg", "box", "g", 12.0, 4.0, 8.0, 30.0, 46000, "Nandini Milk Union", "Walk-in Chiller"),
            ("inv_maida", "Refined Wheat Flour (Maida)", "RAW-FLR-01", "cat_grains", "kg", "bag", "g", 30.0, 10.0, 20.0, 100.0, 3800, "Bangalore Flour Mills", "Dry Grain Store"),
            ("inv_dal", "Black Urad Whole (Makhani)", "RAW-DAL-01", "cat_grains", "kg", "kg", "g", 3.2, 8.0, 12.0, 50.0, 14000, "Organic Pulses Hub", "Dry Grain Store"), # Low stock!
            ("inv_oil", "Cold Pressed Mustard & Refined Oil", "RAW-OIL-01", "cat_oils", "ltr", "tin", "ml", 22.0, 10.0, 15.0, 60.0, 13500, "Fortune Oils Agency", "Oil Store"),
            ("inv_tomato", "Fresh Hybrid Tomatoes", "RAW-TOM-01", "cat_produce", "kg", "crate", "g", 14.0, 6.0, 12.0, 35.0, 2800, "APMC Fresh Greens", "Produce Rack"),
            ("inv_garam_masala", "Royal Garam Masala Blend", "RAW-SP-01", "cat_spices", "kg", "pkt", "g", 4.5, 1.5, 3.0, 10.0, 85000, "Everest Spices", "Spice Rack"),
        ]

        for iid, name, sku, cat, base_u, pur_u, cons_u, stock, min_th, reorder, max_stk, cost, supplier, loc in sample_items:
            stock_f = float(stock)
            min_th_f = float(min_th)
            cost_p = int(cost)
            val_paise = int(round(stock_f * cost_p))

            self._items[iid] = {
                "id": iid,
                "restaurant_id": demo_rest,
                "name": name,
                "sku": sku,
                "category_id": cat,
                "category_name": self._categories.get(cat, {}).get("name", "General"),
                "description": f"Quality food-grade {name} for recipe preparation",
                "unit": base_u, # Legacy compatibility
                "base_unit": base_u,
                "purchase_unit": pur_u,
                "consumption_unit": cons_u,
                "current_stock": stock_f,
                "available_stock": stock_f,
                "opening_stock": stock_f,
                "min_threshold": min_th_f, # Legacy compatibility
                "min_stock": min_th_f,
                "reorder_level": float(reorder),
                "max_stock": float(max_stk),
                "cost_price_paise": cost_p, # Legacy compatibility
                "avg_purchase_cost_paise": cost_p,
                "last_purchase_cost_paise": cost_p,
                "valuation_paise": val_paise,
                "valuation_inr": val_paise / 100.0,
                "supplier_name": supplier,
                "storage_location": loc,
                "is_low_stock": stock_f <= min_th_f,
                "is_out_of_stock": stock_f <= 0,
                "is_perishable": "Chiller" in loc or "Produce" in loc,
                "is_active": True,
                "created_at": now,
            }

    # Category CRUD
    def list_categories(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        cats = [
            c for c in self._categories.values()
            if c.get("restaurant_id") == restaurant_id and (not active_only or c.get("is_active"))
        ]
        return sorted(cats, key=lambda x: x.get("sort_order", 0))

    def get_category(self, category_id: str) -> Optional[Dict[str, Any]]:
        return self._categories.get(category_id)

    def create_category(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        cid = data.get("id") or f"cat_{uuid.uuid4().hex[:8]}"
        record = {
            "id": cid,
            "restaurant_id": restaurant_id,
            "name": data["name"].strip(),
            "description": data.get("description"),
            "sort_order": int(data.get("sort_order", 0)),
            "is_active": bool(data.get("is_active", True)),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._categories[cid] = record
        return record

    def update_category(self, category_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        cat = self._categories.get(category_id)
        if not cat:
            return None
        for k, v in updates.items():
            if k not in ("id", "restaurant_id", "created_at") and v is not None:
                cat[k] = v
        return cat

    # Raw Material / Inventory Item CRUD
    def list_items(
        self,
        restaurant_id: str,
        low_stock_only: bool = False,
        category_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        results = []
        for it in self._items.values():
            if it.get("restaurant_id") != restaurant_id:
                continue
            if not it.get("is_active", True):
                continue
            if low_stock_only and not it.get("is_low_stock"):
                continue
            if category_id and it.get("category_id") != category_id:
                continue
            results.append(it)
        return sorted(results, key=lambda x: x["name"])

    def get_by_id(self, item_id: str) -> Optional[Dict[str, Any]]:
        return self._items.get(item_id)

    def get_by_sku(self, restaurant_id: str, sku: str) -> Optional[Dict[str, Any]]:
        clean_sku = sku.strip().upper()
        for it in self._items.values():
            if it.get("restaurant_id") == restaurant_id and it.get("sku", "").upper() == clean_sku:
                return it
        return None

    def create(self, data: Dict[str, Any]) -> Dict[str, Any]:
        item_id = data.get("id") or f"inv_{uuid.uuid4().hex[:10]}"
        stock = float(data.get("current_stock", data.get("opening_stock", 0.0)))
        min_th = float(data.get("min_stock", data.get("min_threshold", 5.0)))
        reorder = float(data.get("reorder_level", min_th * 1.5))
        max_stk = float(data.get("max_stock", 100.0))
        cost = int(data.get("avg_purchase_cost_paise", data.get("cost_price_paise", 0)))
        cat_id = data.get("category_id")
        cat_name = self._categories.get(cat_id, {}).get("name", "General") if cat_id else "General"
        unit = data.get("base_unit", data.get("unit", "kg"))
        val_paise = int(round(stock * cost))

        record = {
            "id": item_id,
            "restaurant_id": data["restaurant_id"],
            "name": data["name"].strip(),
            "sku": data["sku"].strip().upper(),
            "category_id": cat_id,
            "category_name": cat_name,
            "description": data.get("description"),
            "unit": unit,
            "base_unit": unit,
            "purchase_unit": data.get("purchase_unit", unit),
            "consumption_unit": data.get("consumption_unit", "g" if unit == "kg" else "ml" if unit == "ltr" else unit),
            "current_stock": stock,
            "available_stock": stock,
            "opening_stock": float(data.get("opening_stock", stock)),
            "min_threshold": min_th,
            "min_stock": min_th,
            "reorder_level": reorder,
            "max_stock": max_stk,
            "cost_price_paise": cost,
            "avg_purchase_cost_paise": cost,
            "last_purchase_cost_paise": cost,
            "valuation_paise": val_paise,
            "valuation_inr": val_paise / 100.0,
            "supplier_name": data.get("supplier_name"),
            "supplier_id": data.get("supplier_id"),
            "storage_location": data.get("storage_location", "Main Kitchen Store"),
            "is_low_stock": stock <= min_th,
            "is_out_of_stock": stock <= 0,
            "is_perishable": bool(data.get("is_perishable", False)),
            "is_active": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._items[item_id] = record
        return record

    def update(self, item_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        item = self._items.get(item_id)
        if not item:
            return None
        for k, v in updates.items():
            if k not in ("id", "restaurant_id", "created_at") and v is not None:
                item[k] = v

        # Recalculate computed flags
        if "min_stock" in updates or "min_threshold" in updates or "current_stock" in updates:
            min_th = float(item.get("min_stock", item.get("min_threshold", 5.0)))
            curr = float(item.get("current_stock", 0.0))
            item["is_low_stock"] = curr <= min_th
            item["is_out_of_stock"] = curr <= 0

        # Recalculate valuation
        curr = float(item.get("current_stock", 0.0))
        cost = int(item.get("avg_purchase_cost_paise", item.get("cost_price_paise", 0)))
        item["valuation_paise"] = int(round(curr * cost))
        item["valuation_inr"] = item["valuation_paise"] / 100.0
        return item

    def delete(self, item_id: str) -> bool:
        item = self._items.get(item_id)
        if not item:
            return False
        item["is_active"] = False
        return True

    def adjust_stock(
        self,
        item_id: str,
        adjustment_type: str, # STOCK_IN, STOCK_OUT, WASTAGE, AUDIT
        quantity: float,
        reason: Optional[str] = None,
        cost_price_paise: Optional[int] = None,
        unit: Optional[str] = None,
    ) -> Dict[str, Any]:
        item = self._items.get(item_id)
        if not item:
            raise ResourceNotFoundException("Inventory Item", item_id)

        curr = float(item["current_stock"])
        qty = float(quantity)
        adj_type = adjustment_type.upper()

        if adj_type == "STOCK_IN":
            new_stock = curr + qty
            # Weighted average cost update if cost supplied
            if cost_price_paise and cost_price_paise > 0:
                old_val = curr * item["avg_purchase_cost_paise"]
                added_val = qty * cost_price_paise
                item["avg_purchase_cost_paise"] = int(round((old_val + added_val) / new_stock))
                item["cost_price_paise"] = item["avg_purchase_cost_paise"]
                item["last_purchase_cost_paise"] = int(cost_price_paise)
        elif adj_type in ("STOCK_OUT", "WASTAGE"):
            new_stock = max(0.0, curr - qty)
        else: # AUDIT / SET
            new_stock = max(0.0, qty)

        item["current_stock"] = round(new_stock, 4)
        item["available_stock"] = item["current_stock"]
        min_th = float(item.get("min_stock", item.get("min_threshold", 5.0)))
        item["is_low_stock"] = item["current_stock"] <= min_th
        item["is_out_of_stock"] = item["current_stock"] <= 0

        # Update valuation
        cost = int(item.get("avg_purchase_cost_paise", item.get("cost_price_paise", 0)))
        val_paise = int(round(item["current_stock"] * cost))
        item["valuation_paise"] = val_paise
        item["valuation_inr"] = val_paise / 100.0

        adj_id = f"adj_{uuid.uuid4().hex[:10]}"
        adj_record = {
            "id": adj_id,
            "item_id": item_id,
            "item_name": item["name"],
            "adjustment_type": adj_type,
            "quantity": qty,
            "unit": unit or item.get("base_unit", item.get("unit", "kg")),
            "stock_before": curr,
            "stock_after": item["current_stock"],
            "reason": reason,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._adjustments.append(adj_record)
        return item

    def list_adjustments(self, item_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        results = [
            a for a in self._adjustments
            if not item_id or a.get("item_id") == item_id
        ]
        return sorted(results, key=lambda x: x["created_at"], reverse=True)[:limit]

    def get_valuation_summary(self, restaurant_id: str) -> Dict[str, Any]:
        items = [it for it in self._items.values() if it.get("restaurant_id") == restaurant_id and it.get("is_active", True)]
        total_items = len(items)
        total_valuation_paise = sum(it.get("valuation_paise", 0) for it in items)
        low_stock_count = sum(1 for it in items if it.get("is_low_stock"))
        out_of_stock_count = sum(1 for it in items if it.get("is_out_of_stock"))

        return {
            "restaurant_id": restaurant_id,
            "total_raw_materials": total_items,
            "total_valuation_paise": total_valuation_paise,
            "total_valuation_inr": total_valuation_paise / 100.0,
            "low_stock_count": low_stock_count,
            "out_of_stock_count": out_of_stock_count,
            "currency": "INR",
        }

inventory_repository = InventoryRepository()
