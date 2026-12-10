"""
Business Logic Service for CRM Promos and Discount Calculation.
Enforces integer paise precision for all discounts.
"""

from typing import List, Dict, Any, Optional
from app.repositories.crm_repo import crm_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class CRMService:
    """Calculates promo code validity and paise discount amounts."""

    def __init__(self, repo=crm_repository):
        self.repo = repo

    def list_promos(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        return self.repo.list_promos(restaurant_id, active_only)

    def create_promo(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        code = data.get("code", "").strip().upper()
        if not code:
            raise ValidationException("Promo code is required.")
        existing = self.repo.get_by_code(restaurant_id, code)
        if existing:
            raise ValidationException(f"Promo code '{code}' already exists for this restaurant.")

        data["restaurant_id"] = restaurant_id
        return self.repo.create_promo(data)

    def validate_promo(self, restaurant_id: str, code: str, subtotal_paise: int) -> Dict[str, Any]:
        clean_code = code.strip().upper()
        promo = self.repo.get_by_code(restaurant_id, clean_code)

        if not promo or not promo.get("is_active"):
            return {
                "is_valid": False,
                "code": clean_code,
                "discount_paise": 0,
                "discount_inr": 0.0,
                "new_subtotal_paise": subtotal_paise,
                "message": f"Promo code '{clean_code}' is invalid or expired.",
            }

        # Check usage limit
        limit = promo.get("usage_limit")
        if limit is not None and promo.get("times_used", 0) >= limit:
            return {
                "is_valid": False,
                "code": clean_code,
                "discount_paise": 0,
                "discount_inr": 0.0,
                "new_subtotal_paise": subtotal_paise,
                "message": f"Promo code '{clean_code}' has reached its maximum usage limit.",
            }

        # Check minimum order
        min_order = promo.get("min_order_paise", 0)
        if subtotal_paise < min_order:
            min_inr = min_order / 100.0
            return {
                "is_valid": False,
                "code": clean_code,
                "discount_paise": 0,
                "discount_inr": 0.0,
                "new_subtotal_paise": subtotal_paise,
                "message": f"Minimum order of ₹{min_inr:.2f} required for code '{clean_code}'.",
            }

        # Calculate discount
        dtype = promo.get("discount_type", "percentage")
        dval = promo.get("discount_value", 0)

        if dtype == "percentage":
            calculated_paise = int(round((subtotal_paise * dval) / 100.0))
            max_cap = promo.get("max_discount_paise")
            if max_cap is not None:
                discount_paise = min(calculated_paise, max_cap)
            else:
                discount_paise = calculated_paise
        else:
            # Flat paise discount
            discount_paise = min(dval, subtotal_paise)

        new_subtotal_paise = max(0, subtotal_paise - discount_paise)

        return {
            "is_valid": True,
            "code": clean_code,
            "discount_paise": discount_paise,
            "discount_inr": discount_paise / 100.0,
            "new_subtotal_paise": new_subtotal_paise,
            "message": f"Code '{clean_code}' applied! Saved ₹{discount_paise / 100.0:.2f}.",
        }

    def validate_and_calculate_discount(
        self, restaurant_id: str, code: str, order_total_paise: int
    ) -> Dict[str, Any]:
        res = self.validate_promo(restaurant_id, code, order_total_paise)
        if not res["is_valid"]:
            raise ValidationException(res["message"])
        return {
            "valid": True,
            "code": res["code"],
            "discount_paise": res["discount_paise"],
            "final_total_paise": res["new_subtotal_paise"],
            "message": res["message"],
        }

crm_service = CRMService()

