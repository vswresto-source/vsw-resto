"""
Repository for Menu Categories and Menu Items.
Enforces strict integer paise arithmetic for all pricing calculations.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class MenuRepository:
    """Manages menu categories, dishes, integer paise pricing, and stock status."""

    def __init__(self):
        self._categories: Dict[str, Dict[str, Any]] = {}
        self._items: Dict[str, Dict[str, Any]] = {}
        self._seed_demo_menu()

    def _seed_demo_menu(self):
        demo_rest_id = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        # 1. Seed Categories
        cats = [
            ("cat_starters", "Crispy Starters & Chaat", "Fresh appetizing starters prepared to order", 1),
            ("cat_main_course", "Royal Curries & Main Course", "Rich vegetarian curries with traditional aromatic spices", 2),
            ("cat_tandoor_breads", "Tandoori Breads & Rice", "Freshly baked naans, rotis, and fragrant biryanis", 3),
            ("cat_south_indian", "South Indian Delicacies", "Crispy dosas, soft idlis, and traditional sambar", 4),
            ("cat_beverages", "Beverages & Lassi", "Chilled refreshments and hot beverages", 5),
            ("cat_desserts", "Indian Sweets & Desserts", "Classic handcrafted Indian sweets", 6),
        ]

        for cid, name, desc, order in cats:
            self._categories[cid] = {
                "id": cid,
                "restaurant_id": demo_rest_id,
                "name": name,
                "description": desc,
                "sort_order": order,
                "is_active": True,
                "created_at": now,
            }

        # 2. Seed Items (All prices in strict integer paise: ₹180 = 18000 paise)
        items = [
            ("item_paneer_tikka", "cat_starters", "Paneer Tikka Char-Grilled", "Fresh cottage cheese marinated in spiced yogurt and grilled in clay oven", 22000, True, True, True),
            ("item_crispy_corn", "cat_starters", "Crispy Chilli Corn", "Golden fried sweet corn tossed with bell peppers and black pepper", 18000, True, True, True),
            ("item_hara_bhara", "cat_starters", "Hara Bhara Kabab", "Pan-fried spinach, green pea, and spiced potato patties with mint chutney", 19000, True, False, True),
            ("item_paneer_butter", "cat_main_course", "Paneer Butter Masala", "Cottage cheese cubes simmered in rich creamy tomato and butter gravy", 26000, True, False, True),
            ("item_dal_makhani", "cat_main_course", "Dal Makhani 24hr Slow-Cooked", "Black lentils slow simmered overnight with cream, butter, and mild spices", 23000, True, False, True),
            ("item_veg_dum_biryani", "cat_tandoor_breads", "Hyderabadi Veg Dum Biryani", "Fragrant basmati rice layered with garden vegetables and saffron, served with raita", 25000, True, True, True),
            ("item_butter_naan", "cat_tandoor_breads", "Butter Garlic Naan", "Leavened oven-baked flatbread brushed with fresh garlic and melted butter", 6500, True, False, True),
            ("item_masala_dosa", "cat_south_indian", "Mysore Masala Dosa", "Crispy fermented crepe smeared with red chutney and spiced potato masala", 14000, True, True, True),
            ("item_idli_vada", "cat_south_indian", "Ghee Podi Idli & Vada Combo", "Mini steamed rice cakes tossed in gun powder ghee with crispy medu vada", 12000, True, False, True),
            ("item_mango_lassi", "cat_beverages", "Thick Mango Lassi", "Creamy yogurt drink blended with Alphonso mango pulp and cardamom", 11000, True, False, True),
            ("item_masala_chai", "cat_beverages", "Special Cutting Masala Chai", "Fresh brewed Assam tea infused with ginger, cardamom, and cinnamon", 4000, True, False, True),
            ("item_gulab_jamun", "cat_desserts", "Hot Gulab Jamun with Rabdi", "Mawa dumplings soaked in rose sugar syrup served warm with thick rabdi", 13000, True, False, True),
        ]

        for iid, cid, name, desc, paise, is_veg, is_spicy, is_avail in items:
            self._items[iid] = {
                "id": iid,
                "restaurant_id": demo_rest_id,
                "category_id": cid,
                "name": name,
                "description": desc,
                "price_paise": int(paise),
                "is_veg": is_veg,
                "is_spicy": is_spicy,
                "is_available": is_avail,
                "is_low_stock": False,
                "stock_count": None,
                "image_url": None,
                "created_at": now,
            }

    # Category operations
    def list_categories(self, restaurant_id: str) -> List[Dict[str, Any]]:
        cats = [c for c in self._categories.values() if c.get("restaurant_id") == restaurant_id and c.get("is_active")]
        return sorted(cats, key=lambda x: x.get("sort_order", 0))

    def get_category_by_id(self, category_id: str) -> Optional[Dict[str, Any]]:
        return self._categories.get(category_id)

    def create_category(self, data: Dict[str, Any]) -> Dict[str, Any]:
        cid = data.get("id") or f"cat_{uuid.uuid4().hex[:10]}"
        record = {
            "id": cid,
            "restaurant_id": data["restaurant_id"],
            "name": data["name"],
            "description": data.get("description"),
            "sort_order": int(data.get("sort_order", 0)),
            "is_active": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._categories[cid] = record
        return record

    def update_category(self, category_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        record = self._categories.get(category_id)
        if not record:
            return None
        for key, value in updates.items():
            if value is not None and key not in ("id", "restaurant_id", "created_at"):
                record[key] = value
        return record

    # Item operations
    def list_items(
        self,
        restaurant_id: str,
        category_id: Optional[str] = None,
        available_only: bool = False
    ) -> List[Dict[str, Any]]:
        results = []
        for item in self._items.values():
            if item.get("restaurant_id") != restaurant_id:
                continue
            if category_id and item.get("category_id") != category_id:
                continue
            if available_only and not item.get("is_available"):
                continue
            
            # Enrich with category name
            item_copy = dict(item)
            cat = self._categories.get(item.get("category_id", ""))
            item_copy["category_name"] = cat.get("name") if cat else None
            results.append(item_copy)
            
        return results

    def get_item_by_id(self, item_id: str) -> Optional[Dict[str, Any]]:
        item = self._items.get(item_id)
        if not item:
            return None
        item_copy = dict(item)
        cat = self._categories.get(item.get("category_id", ""))
        item_copy["category_name"] = cat.get("name") if cat else None
        return item_copy

    def create_item(self, data: Dict[str, Any]) -> Dict[str, Any]:
        item_id = data.get("id") or f"item_{uuid.uuid4().hex[:10]}"
        price_paise = int(data["price_paise"])
        if price_paise < 0:
            raise ValueError("price_paise must be a non-negative integer.")

        record = {
            "id": item_id,
            "restaurant_id": data["restaurant_id"],
            "category_id": data["category_id"],
            "name": data["name"],
            "description": data.get("description"),
            "price_paise": price_paise,
            "is_veg": bool(data.get("is_veg", True)),
            "is_spicy": bool(data.get("is_spicy", False)),
            "is_available": bool(data.get("is_available", True)),
            "is_low_stock": bool(data.get("is_low_stock", False)),
            "stock_count": data.get("stock_count"),
            "image_url": data.get("image_url"),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._items[item_id] = record
        return record

    def update_item(self, item_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        record = self._items.get(item_id)
        if not record:
            return None
        for key, value in updates.items():
            if value is not None and key not in ("id", "restaurant_id", "created_at"):
                if key == "price_paise":
                    value = int(value)
                    if value < 0:
                        raise ValueError("price_paise must be a non-negative integer.")
                record[key] = value
        return record

    def set_availability(self, item_id: str, is_available: bool) -> Optional[Dict[str, Any]]:
        record = self._items.get(item_id)
        if not record:
            return None
        record["is_available"] = bool(is_available)
        if not record["is_available"]:
            record["is_low_stock"] = False
        return record

    def set_stock_status(self, item_id: str, status: str, stock_count: Optional[int] = None) -> Optional[Dict[str, Any]]:
        record = self._items.get(item_id)
        if not record:
            return None
        if status == "out_of_stock":
            record["is_available"] = False
            record["is_low_stock"] = False
            record["stock_count"] = 0
        elif status == "low_stock":
            record["is_available"] = True
            record["is_low_stock"] = True
            record["stock_count"] = stock_count if stock_count is not None else (record.get("stock_count") or 5)
        else: # "in_stock"
            record["is_available"] = True
            record["is_low_stock"] = False
            record["stock_count"] = None
        return record

# Global singleton repository
menu_repository = MenuRepository()
