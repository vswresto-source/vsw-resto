"""
Business logic service for Kitchen Inventory, Categories, Raw Materials, and Valuation.
Guarantees backward compatibility with existing tests and order flows.
"""

from typing import List, Dict, Any, Optional
from app.repositories.inventory_repo import inventory_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class InventoryService:
    """Manages restaurant raw material stock, categories, threshold alerts, and valuation."""

    def __init__(self, inv_repo=inventory_repository):
        self.inv_repo = inv_repo

    # Category methods
    def list_categories(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        return self.inv_repo.list_categories(restaurant_id, active_only)

    def get_category(self, category_id: str) -> Dict[str, Any]:
        cat = self.inv_repo.get_category(category_id)
        if not cat:
            raise ResourceNotFoundException("Inventory Category", category_id)
        return cat

    def create_category(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        name = data.get("name", "").strip()
        if not name:
            raise ValidationException("Category name is required.")
        return self.inv_repo.create_category(restaurant_id, data)

    def update_category(self, category_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updated = self.inv_repo.update_category(category_id, updates)
        if not updated:
            raise ResourceNotFoundException("Inventory Category", category_id)
        return updated

    # Raw Material / Inventory Item methods
    def list_inventory(
        self,
        restaurant_id: str,
        low_stock_only: bool = False,
        category_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        return self.inv_repo.list_items(restaurant_id, low_stock_only=low_stock_only, category_id=category_id)

    def get_inventory_item(self, item_id: str) -> Dict[str, Any]:
        item = self.inv_repo.get_by_id(item_id)
        if not item:
            raise ResourceNotFoundException("Inventory Item", item_id)
        return item

    def create_inventory_item(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        name = data.get("name", "").strip()
        sku = data.get("sku", "").strip().upper()
        if not name:
            raise ValidationException("Item name is required.")
        if not sku:
            raise ValidationException("Item SKU is required.")

        # Check unique SKU within tenant
        existing = self.inv_repo.get_by_sku(restaurant_id, sku)
        if existing:
            raise ValidationException(f"SKU '{sku}' already exists for ingredient '{existing['name']}'.")

        data["restaurant_id"] = restaurant_id
        data["name"] = name
        data["sku"] = sku
        return self.inv_repo.create(data)

    def update_inventory_item(self, item_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updated = self.inv_repo.update(item_id, updates)
        if not updated:
            raise ResourceNotFoundException("Inventory Item", item_id)
        return updated

    def delete_inventory_item(self, item_id: str) -> bool:
        deleted = self.inv_repo.delete(item_id)
        if not deleted:
            raise ResourceNotFoundException("Inventory Item", item_id)
        return True

    def adjust_stock(
        self,
        item_id: str,
        adjustment_type: str,
        quantity: float,
        reason: Optional[str] = None,
        cost_price_paise: Optional[int] = None,
        unit: Optional[str] = None,
    ) -> Dict[str, Any]:
        if quantity <= 0:
            raise ValidationException("Adjustment quantity must be greater than zero.")
        valid_types = ("STOCK_IN", "STOCK_OUT", "WASTAGE", "AUDIT")
        if adjustment_type.upper() not in valid_types:
            raise ValidationException(f"adjustment_type must be one of: {', '.join(valid_types)}")

        return self.inv_repo.adjust_stock(
            item_id=item_id,
            adjustment_type=adjustment_type,
            quantity=quantity,
            reason=reason,
            cost_price_paise=cost_price_paise,
            unit=unit,
        )

    def get_low_stock_alerts(self, restaurant_id: str) -> List[Dict[str, Any]]:
        return self.inv_repo.list_items(restaurant_id, low_stock_only=True)

    def list_adjustments(self, item_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        return self.inv_repo.list_adjustments(item_id=item_id, limit=limit)

    def get_valuation(self, restaurant_id: str) -> Dict[str, Any]:
        return self.inv_repo.get_valuation_summary(restaurant_id)

inventory_service = InventoryService()
