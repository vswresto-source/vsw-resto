"""
Business logic service for Customer Profiles and Dining History.
"""

from typing import List, Dict, Any, Optional
from app.repositories.customer_repo import customer_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class CustomerService:
    """Handles customer lookup, visit history, and loyalty tier determination."""

    def __init__(self, repo=customer_repository):
        self.repo = repo

    def list_customers(self, restaurant_id: str) -> List[Dict[str, Any]]:
        return self.repo.list_customers(restaurant_id)

    def get_customer_by_phone(self, restaurant_id: str, phone: str) -> Dict[str, Any]:
        cust = self.repo.get_by_phone(restaurant_id, phone)
        if not cust:
            raise ResourceNotFoundException("Customer", phone)
        return cust

    def register_or_update(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        phone = data.get("phone", "").strip()
        if not phone:
            raise ValidationException("phone number is required.")
        return self.repo.find_or_create(restaurant_id, phone, data.get("name"))

    def record_dine_in(
        self,
        restaurant_id: str,
        phone: str,
        spend_paise: int,
        dish_names: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        return self.repo.record_visit_and_spend(restaurant_id, phone, spend_paise, dish_names)

customer_service = CustomerService()

