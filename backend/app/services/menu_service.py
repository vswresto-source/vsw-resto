"""
Business logic service for Menu Categories and Menu Items.
Enforces strict integer paise arithmetic (1 INR = 100 paise) and stock status.
"""

from typing import List, Dict, Any, Optional
from app.repositories.menu_repo import menu_repository
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException
from app.integrations.firebase_firestore import get_firestore_client

class MenuService:
    """Manages menu catalog, pricing in integer paise, and stock toggling."""

    def __init__(self, menu_repo=menu_repository, rest_repo=restaurant_repository):
        self.menu_repo = menu_repo
        self.rest_repo = rest_repo

    # Categories
    def list_categories(self, restaurant_id: str) -> List[Dict[str, Any]]:
        categories = self.menu_repo.list_categories(restaurant_id)
        if categories:
            return categories

        db = get_firestore_client()
        if db is None:
            return categories

        snapshots = (
            db.collection("categories")
            .where("restaurantId", "==", restaurant_id)
            .stream()
        )
        categories = []
        for snapshot in snapshots:
            data = snapshot.to_dict() or {}
            if data.get("isActive", True) is False:
                continue
            categories.append({
                "id": snapshot.id,
                "restaurant_id": data.get("restaurantId", restaurant_id),
                "name": data["name"],
                "description": data.get("description"),
                "sort_order": int(data.get("sortOrder", 0)),
                "is_active": True,
                "created_at": data.get("createdAt", ""),
            })
        return sorted(categories, key=lambda category: category["sort_order"])

    def create_category(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        if not data.get("name"):
            raise ValidationException("Category name is required.")
        data["restaurant_id"] = restaurant_id
        return self.menu_repo.create_category(data)

    def update_category(self, category_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updated = self.menu_repo.update_category(category_id, updates)
        if not updated:
            raise ResourceNotFoundException("Menu Category", category_id)
        return updated

    # Items
    def list_items(
        self,
        restaurant_id: str,
        category_id: Optional[str] = None,
        available_only: bool = False
    ) -> List[Dict[str, Any]]:
        items = self.menu_repo.list_items(restaurant_id, category_id, available_only)
        if items:
            return items

        db = get_firestore_client()
        if db is None:
            return items

        snapshots = (
            db.collection("menuItems")
            .where("restaurantId", "==", restaurant_id)
            .stream()
        )
        items = []
        for snapshot in snapshots:
            data = snapshot.to_dict() or {}
            is_available = data.get("isAvailable", True)
            if category_id and data.get("categoryId") != category_id:
                continue
            if available_only and not is_available:
                continue
            items.append({
                "id": snapshot.id,
                "restaurant_id": data.get("restaurantId", restaurant_id),
                "category_id": data["categoryId"],
                "name": data["name"],
                "description": data.get("description"),
                "price_paise": int(data["pricePaise"]),
                "is_veg": bool(data.get("isVeg", True)),
                "is_spicy": bool(data.get("isSpicy", False)),
                "is_available": bool(is_available),
                "is_low_stock": bool(data.get("isLowStock", False)),
                "stock_count": data.get("stockCount"),
                "image_url": data.get("imageUrl"),
                "created_at": data.get("createdAt", ""),
            })
        return items

    def get_item(self, item_id: str) -> Dict[str, Any]:
        item = self.menu_repo.get_item_by_id(item_id)
        if not item:
            raise ResourceNotFoundException("Menu Item", item_id)
        return item

    def create_item(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        if not data.get("name"):
            raise ValidationException("Item name is required.")
        if not data.get("category_id"):
            raise ValidationException("category_id is required.")
        
        # Verify category belongs to this restaurant or exists
        category = self.menu_repo.get_category_by_id(data["category_id"])
        if not category or category.get("restaurant_id") != restaurant_id:
            raise ValidationException(f"Category '{data['category_id']}' does not belong to restaurant '{restaurant_id}'.")

        # Parse and enforce price_paise
        price_paise = data.get("price_paise")
        if price_paise is None:
            # Handle accidental rupee input with conversion
            price_inr = data.get("price") or data.get("price_inr")
            if price_inr is not None:
                price_paise = int(round(float(price_inr) * 100))
            else:
                raise ValidationException("price_paise is required.")

        try:
            price_paise = int(price_paise)
            if price_paise < 0:
                raise ValueError()
        except (ValueError, TypeError):
            raise ValidationException("price_paise must be a positive integer in paise (e.g. ₹150 = 15000).")

        data["restaurant_id"] = restaurant_id
        data["price_paise"] = price_paise
        return self.menu_repo.create_item(data)

    def update_item(self, item_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        if "price_paise" in updates and updates["price_paise"] is not None:
            try:
                updates["price_paise"] = int(updates["price_paise"])
                if updates["price_paise"] < 0:
                    raise ValueError()
            except (ValueError, TypeError):
                raise ValidationException("price_paise must be a positive integer in paise.")

        updated = self.menu_repo.update_item(item_id, updates)
        if not updated:
            raise ResourceNotFoundException("Menu Item", item_id)
        return updated

    def set_availability(self, item_id: str, is_available: bool) -> Dict[str, Any]:
        updated = self.menu_repo.set_availability(item_id, is_available)
        if not updated:
            raise ResourceNotFoundException("Menu Item", item_id)
        return updated

    def set_stock_status(
        self,
        item_id: str,
        status: str,
        stock_count: Optional[int] = None,
        restaurant_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        if status not in ("in_stock", "low_stock", "out_of_stock"):
            raise ValidationException("status must be 'in_stock', 'low_stock', or 'out_of_stock'.")
        updated = self.menu_repo.set_stock_status(item_id, status, stock_count)
        if not updated:
            raise ResourceNotFoundException("Menu Item", item_id)
        return updated

menu_service = MenuService()
