"""
Business Logic Service for Waiter Management, Floor Assignments, and Service Calling.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
from app.repositories.waiter_repo import waiter_repository
from app.repositories.order_repo import order_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class WaiterService:
    """Handles waiter registry, order table assignment, and floor call routing."""

    def __init__(self, waiter_repo=waiter_repository, order_repo=order_repository):
        self.waiter_repo = waiter_repo
        self.order_repo = order_repo

    def list_waiters(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        return self.waiter_repo.list_waiters(restaurant_id, active_only)

    def get_waiter(self, waiter_id: str) -> Dict[str, Any]:
        waiter = self.waiter_repo.get_waiter_by_id(waiter_id)
        if not waiter:
            raise ResourceNotFoundException("Waiter", waiter_id)
        return waiter

    def create_waiter(self, restaurant_id_or_data: Any, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if isinstance(restaurant_id_or_data, dict) and data is None:
            data = dict(restaurant_id_or_data)
            restaurant_id = data.get("restaurant_id", "rest_demo_annapurna")
        else:
            restaurant_id = str(restaurant_id_or_data)
            data = dict(data or {})

        name = data.get("name", "").strip()
        code = data.get("employee_code", "").strip().upper()
        if not name:
            raise ValidationException("Waiter name is required.")
        if not code:
            raise ValidationException("Employee code is required.")

        # Check unique employee code for this restaurant
        existing = self.waiter_repo.get_waiter_by_code(restaurant_id, code)
        if existing:
            raise ValidationException(f"Employee code '{code}' already registered to {existing.get('name')}.")

        data["restaurant_id"] = restaurant_id
        data["name"] = name
        data["employee_code"] = code
        return self.waiter_repo.create_waiter(data)

    def update_waiter(self, waiter_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updated = self.waiter_repo.update_waiter(waiter_id, updates)
        if not updated:
            raise ResourceNotFoundException("Waiter", waiter_id)
        return updated

    def delete_waiter(self, waiter_id: str) -> bool:
        deleted = self.waiter_repo.delete_waiter(waiter_id)
        if not deleted:
            raise ResourceNotFoundException("Waiter", waiter_id)
        return True

    def assign_to_order(self, restaurant_id: str, order_id: str, waiter_id: str) -> Dict[str, Any]:
        waiter = self.get_waiter(waiter_id)
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)

        now = datetime.now(timezone.utc).isoformat()
        updates = {
            "assigned_waiter_id": waiter["id"],
            "assigned_waiter_name": waiter["name"],
            "picked_up_by_waiter_at": now,
        }
        updated_order = self.order_repo.update(order_id, updates)
        return {
            "success": True,
            "order_id": order_id,
            "waiter_id": waiter["id"],
            "waiter_name": waiter["name"],
            "assigned_at": now,
            "order": updated_order,
        }

    def mark_order_served(self, order_id: str, waiter_id: Optional[str] = None) -> Dict[str, Any]:
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)

        target_waiter_id = waiter_id or order.get("assigned_waiter_id")
        now = datetime.now(timezone.utc).isoformat()
        updates = {
            "status": "served",
            "served_at": now,
        }
        if target_waiter_id:
            updates["assigned_waiter_id"] = target_waiter_id
            self.waiter_repo.increment_orders_served(target_waiter_id)

        updated_order = self.order_repo.update(order_id, updates)
        return {
            "success": True,
            "order_id": order_id,
            "status": "served",
            "served_at": now,
            "waiter_id": target_waiter_id,
            "order": updated_order,
        }

    def call_waiter_from_table(
        self,
        restaurant_id: str,
        table_number: str,
        service_type: str = "waiter",
        notes: Optional[str] = None
    ) -> Dict[str, Any]:
        if not table_number:
            raise ValidationException("table_number is required.")
        return self.waiter_repo.record_service_call(
            restaurant_id, table_number, service_type, notes
        )

    def list_service_calls(self, restaurant_id: str, pending_only: bool = True) -> List[Dict[str, Any]]:
        return self.waiter_repo.list_service_calls(restaurant_id, pending_only)

    def resolve_service_call(self, call_id: str) -> Dict[str, Any]:
        resolved = self.waiter_repo.resolve_service_call(call_id)
        if not resolved:
            raise ResourceNotFoundException("Service Call", call_id)
        return resolved

    def assign_order_to_waiter(self, restaurant_id: str, waiter_id: str, order_id: str) -> Dict[str, Any]:
        return self.assign_to_order(restaurant_id, order_id, waiter_id)

    def increment_served_count(self, restaurant_id: str, waiter_id: str) -> Dict[str, Any]:
        self.waiter_repo.increment_orders_served(waiter_id)
        return self.get_waiter(waiter_id)

    def create_service_call(self, data: Dict[str, Any]) -> Dict[str, Any]:
        table_num = str(data.get("table_number") or data.get("table_label") or data.get("table_id") or "1")
        req_type = str(data.get("service_type") or data.get("request_type") or "waiter")
        return self.call_waiter_from_table(
            restaurant_id=data.get("restaurant_id", "rest_demo_annapurna"),
            table_number=table_num,
            service_type=req_type,
            notes=data.get("notes"),
        )


waiter_service = WaiterService()
