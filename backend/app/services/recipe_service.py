
"""
Recipe Builder, Food Costing & Automatic Stock Consumption Engine for VSW Inventory 360.
Integrates with POS, QR Orders, and KDS to automatically deduct raw material stock.
Features strict idempotency to prevent duplicate deductions and auditable cancellation reversal.
"""

from typing import List, Dict, Any, Optional
import uuid
from datetime import datetime, timezone

from app.repositories.inventory_repo import inventory_repository
from app.services.unit_conversion_service import unit_conversion_service
from app.core.exceptions import ResourceNotFoundException, ValidationException


class RecipeService:
    """Manages dish Bill of Materials (BOM) and automatic stock consumption."""

    def __init__(
        self,
        inv_repo=inventory_repository,
        unit_service=unit_conversion_service
    ):
        self.inv_repo = inv_repo
        self.unit_service = unit_service

        # menu_item_id -> recipe
        self._recipes: Dict[str, Dict[str, Any]] = {}

        # order_id -> list of deductions
        self._consumed_orders: Dict[str, List[Dict[str, Any]]] = {}

        self._seed_demo_recipes()

    def _seed_demo_recipes(self):
        demo_rest = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        # Recipe for Paneer Tikka
        # Total theoretical cost = 7080 paise
        self._recipes["item_paneer_tikka"] = {
            "id": "rec_paneer_tikka",
            "restaurant_id": demo_rest,
            "menu_item_id": "item_paneer_tikka",
            "name": "Paneer Tikka Recipe & BOM",
            "version": 1,
            "yield_portions": 1.0,
            "prep_loss_percent": 3.0,
            "theoretical_cost_paise": 7080,
            "is_active": True,
            "created_at": now,
            "ingredients": [
                {
                    "material_id": "inv_paneer",
                    "material_name": "Fresh Malai Paneer",
                    "quantity": 0.150,
                    "unit": "kg",
                    "cost_paise": 4800,
                },
                {
                    "material_id": "inv_tomato",
                    "material_name": "Fresh Hybrid Tomatoes",
                    "quantity": 0.100,
                    "unit": "kg",
                    "cost_paise": 280,
                },
                {
                    "material_id": "inv_butter",
                    "material_name": "Yellow Table Butter",
                    "quantity": 0.025,
                    "unit": "kg",
                    "cost_paise": 1150,
                },
                {
                    "material_id": "inv_garam_masala",
                    "material_name": "Royal Garam Masala Blend",
                    "quantity": 0.010,
                    "unit": "kg",
                    "cost_paise": 850,
                },
            ],
        }

    def create_or_update_recipe(
        self,
        restaurant_id: str,
        menu_item_id: str,
        data: Dict[str, Any]
    ) -> Dict[str, Any]:

        ingredients_raw = data.get("ingredients", [])

        if not ingredients_raw:
            raise ValidationException(
                "Recipe must contain at least one ingredient."
            )

        yield_portions = float(data.get("yield_portions", 1.0))

        if yield_portions <= 0:
            raise ValidationException(
                "yield_portions must be greater than zero."
            )

        prep_loss = float(data.get("prep_loss_percent", 0.0))

        if not 0 <= prep_loss < 100:
            raise ValidationException(
                "prep_loss_percent must be between 0 and less than 100."
            )

        saved_ingredients = []
        total_cost_paise = 0

        for ing in ingredients_raw:
            m_id = ing.get("material_id")
            mat = self.inv_repo.get_by_id(m_id)

            if not mat:
                raise ResourceNotFoundException("Raw Material", m_id)

            qty = float(ing.get("quantity", 0.0))

            if qty <= 0:
                raise ValidationException(
                    f"Quantity for {mat['name']} must be greater than zero."
                )

            unit = ing.get("unit", mat["consumption_unit"])

            qty_in_base = self.unit_service.convert_quantity(
                qty,
                unit,
                mat["base_unit"]
            )

            cost_per_base = mat["avg_purchase_cost_paise"]
            ing_cost_paise = int(round(qty_in_base * cost_per_base))

            total_cost_paise += ing_cost_paise

            saved_ingredients.append({
                "material_id": m_id,
                "material_name": mat["name"],
                "quantity": qty,
                "quantity_in_base": qty_in_base,
                "unit": unit,
                "base_unit": mat["base_unit"],
                "cost_paise": ing_cost_paise,
            })

        # Apply preparation loss factor.
        if prep_loss > 0:
            loss_multiplier = 1.0 / (1.0 - (prep_loss / 100.0))
            portion_cost_paise = int(
                round(
                    (total_cost_paise * loss_multiplier) / yield_portions
                )
            )
        else:
            portion_cost_paise = int(
                round(total_cost_paise / yield_portions)
            )

        recipe_id = f"rec_{menu_item_id}"

        record = {
            "id": recipe_id,
            "restaurant_id": restaurant_id,
            "menu_item_id": menu_item_id,
            "name": data.get("name") or f"Recipe for {menu_item_id}",
            "version": int(data.get("version", 1)),
            "yield_portions": yield_portions,
            "prep_loss_percent": prep_loss,
            "theoretical_cost_paise": portion_cost_paise,
            "is_active": bool(data.get("is_active", True)),
            "ingredients": saved_ingredients,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

        self._recipes[menu_item_id] = record

        return record

    def get_recipe(
        self,
        menu_item_id: str
    ) -> Optional[Dict[str, Any]]:
        return self._recipes.get(menu_item_id)

    def list_recipes(
        self,
        restaurant_id: str
    ) -> List[Dict[str, Any]]:
        return [
            recipe
            for recipe in self._recipes.values()
            if recipe.get("restaurant_id") == restaurant_id
        ]

    # NEW: Delete recipe by recipe ID or menu item ID.
    def delete_recipe(
        self,
        recipe_id: str,
        restaurant_id: Optional[str] = None
    ) -> bool:
        """
        Delete a recipe definition.

        Accepts either:
        - recipe ID, e.g. rec_item_paneer_tikka
        - menu item ID, e.g. item_paneer_tikka

        If restaurant_id is provided, the recipe must belong
        to that restaurant.

        Returns True when deleted, False when not found.
        """

        recipe_key = None

        # First check whether the supplied ID is the menu_item_id.
        if recipe_id in self._recipes:
            recipe_key = recipe_id

        else:
            # Otherwise find the recipe using its recipe ID.
            for menu_item_id, recipe in self._recipes.items():
                if recipe.get("id") == recipe_id:
                    recipe_key = menu_item_id
                    break

        if recipe_key is None:
            return False

        recipe = self._recipes[recipe_key]

        # Optional restaurant ownership check.
        if (
            restaurant_id is not None
            and recipe.get("restaurant_id") != restaurant_id
        ):
            return False

        del self._recipes[recipe_key]

        return True

    # Automatic Stock Consumption on Order placement / fulfillment.
    def consume_stock_for_order(
        self,
        order_id: str,
        restaurant_id: str,
        order_items: List[Dict[str, Any]],
        order_number: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Deducts raw material stock based on ordered dish recipes.

        Idempotent: will NEVER deduct twice for the same order_id.
        """

        if order_id in self._consumed_orders:
            return {
                "success": True,
                "order_id": order_id,
                "already_consumed": True,
                "deductions": self._consumed_orders[order_id],
            }

        deductions = []
        now = datetime.now(timezone.utc).isoformat()
        ord_num = order_number or order_id

        for item in order_items:
            menu_item_id = item.get("menu_item_id")
            order_qty = int(item.get("quantity", 1))

            recipe = self._recipes.get(menu_item_id)

            if not recipe or not recipe.get("is_active"):
                continue

            # Avoid using a recipe belonging to another restaurant.
            if recipe.get("restaurant_id") != restaurant_id:
                continue

            for ingredient in recipe.get("ingredients", []):
                material_id = ingredient["material_id"]

                qty_per_portion = ingredient.get(
                    "quantity_in_base",
                    ingredient["quantity"]
                )

                total_to_deduct = float(qty_per_portion) * order_qty

                updated_mat = self.inv_repo.adjust_stock(
                    item_id=material_id,
                    adjustment_type="STOCK_OUT",
                    quantity=total_to_deduct,
                    reason=(
                        f"Recipe consumption for Order #{ord_num} "
                        f"({item.get('name', menu_item_id)} x{order_qty})"
                    ),
                    unit=ingredient.get("base_unit", "kg"),
                )

                deductions.append({
                    "material_id": material_id,
                    "material_name": ingredient["material_name"],
                    "quantity_deducted": total_to_deduct,
                    "unit": ingredient.get("base_unit", "kg"),
                    "stock_remaining": updated_mat["current_stock"],
                    "dish_name": item.get("name"),
                    "dish_quantity": order_qty,
                    "deducted_at": now,
                })

        self._consumed_orders[order_id] = deductions

        return {
            "success": True,
            "order_id": order_id,
            "already_consumed": False,
            "deductions": deductions,
        }

    # Order Cancellation & Stock Reversal.
    def reverse_stock_consumption(
        self,
        order_id: str,
        reason: str = "Order Cancelled"
    ) -> Dict[str, Any]:
        """
        Reverses stock consumption if an order was cancelled
        before food was served/prepared.
        """

        deductions = self._consumed_orders.get(order_id)

        if not deductions:
            return {
                "success": False,
                "message": (
                    f"No consumption record found for order '{order_id}'."
                ),
            }

        reversals = []

        for deduction in deductions:
            material_id = deduction["material_id"]
            qty = deduction["quantity_deducted"]

            updated = self.inv_repo.adjust_stock(
                item_id=material_id,
                adjustment_type="STOCK_IN",
                quantity=qty,
                reason=f"Reversal for Order #{order_id}: {reason}",
                unit=deduction["unit"],
            )

            reversals.append({
                "material_id": material_id,
                "material_name": deduction["material_name"],
                "quantity_restored": qty,
                "unit": deduction["unit"],
                "stock_after": updated["current_stock"],
            })

        # Remove from active consumed set to prevent double reversal.
        del self._consumed_orders[order_id]

        return {
            "success": True,
            "order_id": order_id,
            "reversals": reversals,
            "reason": reason,
        }


recipe_service = RecipeService()
