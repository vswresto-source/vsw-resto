"""
Repository for Waiters, Table Floor Assignments, and Service Buzzer Calls.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class WaiterRepository:
    """Manages waiter profiles, table assignments, and floor calling queue."""

    def __init__(self):
        self._waiters: Dict[str, Dict[str, Any]] = {}
        self._service_calls: Dict[str, Dict[str, Any]] = {}
        self._seed_demo_waiters()

    def _seed_demo_waiters(self):
        demo_rest_id = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        waiters = [
            ("wtr_1", "Rajesh Kumar", "+91 98765 43210", "EMP-101", ["Main Dining Hall", "Garden Patio"], 42),
            ("wtr_2", "Suresh Patel", "+91 98765 43211", "EMP-102", ["AC Family Section"], 38),
            ("wtr_3", "Ankit Sharma", "+91 98765 43212", "EMP-103", ["Rooftop Lounge", "Main Dining Hall"], 29),
        ]

        for wid, name, phone, code, sections, served in waiters:
            self._waiters[wid] = {
                "id": wid,
                "restaurant_id": demo_rest_id,
                "name": name,
                "phone": phone,
                "employee_code": code,
                "pin_code": "1234",
                "assigned_sections": sections,
                "is_active": True,
                "total_orders_served": served,
                "created_at": now,
            }

    def list_waiters(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        waiters = [
            w for w in self._waiters.values()
            if w.get("restaurant_id") == restaurant_id and (not active_only or w.get("is_active"))
        ]
        return sorted(waiters, key=lambda x: x.get("name", ""))

    def get_waiter_by_id(self, waiter_id: str) -> Optional[Dict[str, Any]]:
        return self._waiters.get(waiter_id)

    def get_waiter_by_code(self, restaurant_id: str, employee_code: str) -> Optional[Dict[str, Any]]:
        for w in self._waiters.values():
            if w.get("restaurant_id") == restaurant_id and w.get("employee_code") == employee_code:
                return w
        return None

    def create_waiter(self, data: Dict[str, Any]) -> Dict[str, Any]:
        waiter_id = data.get("id") or f"wtr_{uuid.uuid4().hex[:8]}"
        sections = data.get("assigned_sections") or []
        if isinstance(sections, str):
            sections = [s.strip() for s in sections.split(",") if s.strip()]

        record = {
            "id": waiter_id,
            "restaurant_id": data["restaurant_id"],
            "name": data["name"].strip(),
            "phone": data["phone"].strip(),
            "employee_code": data["employee_code"].strip().upper(),
            "pin_code": str(data.get("pin_code") or "1234").strip(),
            "assigned_sections": sections,
            "is_active": bool(data.get("is_active", True)),
            "total_orders_served": int(data.get("total_orders_served", 0)),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._waiters[waiter_id] = record
        return record

    def verify_waiter_pin(self, restaurant_id: str, employee_code: str, pin_code: str) -> Optional[Dict[str, Any]]:
        target_code = employee_code.strip().upper()
        target_pin = pin_code.strip()
        for w in self._waiters.values():
            if (
                w.get("restaurant_id") == restaurant_id
                and w.get("is_active")
                and str(w.get("employee_code", "")).upper() == target_code
                and str(w.get("pin_code", "1234")) == target_pin
            ):
                return w
        return None

    def update_waiter(self, waiter_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        record = self._waiters.get(waiter_id)
        if not record:
            return None
        for key, value in updates.items():
            if value is not None and key not in ("id", "restaurant_id", "created_at"):
                if key == "assigned_sections" and isinstance(value, str):
                    value = [s.strip() for s in value.split(",") if s.strip()]
                record[key] = value
        return record

    def increment_orders_served(self, waiter_id: str) -> Optional[Dict[str, Any]]:
        record = self._waiters.get(waiter_id)
        if not record:
            return None
        record["total_orders_served"] = record.get("total_orders_served", 0) + 1
        return record

    def delete_waiter(self, waiter_id: str) -> bool:
        if waiter_id in self._waiters:
            del self._waiters[waiter_id]
            return True
        return False

    # Floor Service Calls
    def record_service_call(self, restaurant_id: str, table_number: str, service_type: str = "waiter", notes: Optional[str] = None) -> Dict[str, Any]:
        call_id = f"call_{uuid.uuid4().hex[:8]}"
        record = {
            "id": call_id,
            "call_id": call_id,
            "restaurant_id": restaurant_id,
            "table_number": table_number,
            "service_type": service_type,
            "notes": notes,
            "status": "pending",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._service_calls[call_id] = record
        return record

    def list_service_calls(self, restaurant_id: str, pending_only: bool = True) -> List[Dict[str, Any]]:
        calls = [
            c for c in self._service_calls.values()
            if c.get("restaurant_id") == restaurant_id and (not pending_only or c.get("status") == "pending")
        ]
        return sorted(calls, key=lambda x: x.get("created_at", ""), reverse=True)

    def resolve_service_call(self, call_id: str) -> Optional[Dict[str, Any]]:
        record = self._service_calls.get(call_id)
        if not record:
            return None
        record["status"] = "resolved"
        record["resolved_at"] = datetime.now(timezone.utc).isoformat()
        return record

# Global singleton repository
waiter_repository = WaiterRepository()
