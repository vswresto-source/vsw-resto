"""
Repository for Restaurant Branches and Multi-Outlet Locations.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class BranchRepository:
    """Manages restaurant branch outlets."""

    def __init__(self):
        self._branches: Dict[str, Dict[str, Any]] = {}
        self._seed_demo_branches()

    def _seed_demo_branches(self):
        demo_rest_id = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        branches = [
            ("br_indiranagar", "Annapurna Heritage - Indiranagar Flagship", "ANN-01", "+91 80 2520 1234", "100 Feet Road, Indiranagar, Bengaluru, KA 560038", True),
            ("br_koramangala", "Annapurna Express - Koramangala", "ANN-02", "+91 80 4120 5678", "5th Block, Koramangala, Bengaluru, KA 560095", False),
        ]

        for bid, name, code, phone, addr, is_main in branches:
            self._branches[bid] = {
                "id": bid,
                "restaurant_id": demo_rest_id,
                "name": name,
                "branch_code": code,
                "phone": phone,
                "address": addr,
                "is_main_branch": is_main,
                "is_active": True,
                "created_at": now,
            }

    def list_branches(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        branches = [
            b for b in self._branches.values()
            if b.get("restaurant_id") == restaurant_id and (not active_only or b.get("is_active"))
        ]
        return sorted(branches, key=lambda x: (not x.get("is_main_branch"), x.get("name", "")))

    def get_by_id(self, branch_id: str) -> Optional[Dict[str, Any]]:
        return self._branches.get(branch_id)

    def get_by_code(self, restaurant_id: str, branch_code: str) -> Optional[Dict[str, Any]]:
        clean_code = branch_code.strip().upper()
        for b in self._branches.values():
            if b.get("restaurant_id") == restaurant_id and b.get("branch_code") == clean_code:
                return b
        return None

    def create_branch(self, data: Dict[str, Any]) -> Dict[str, Any]:
        bid = data.get("id") or f"br_{uuid.uuid4().hex[:8]}"
        clean_code = data["branch_code"].strip().upper()

        record = {
            "id": bid,
            "restaurant_id": data["restaurant_id"],
            "name": data["name"].strip(),
            "branch_code": clean_code,
            "phone": (data.get("phone") or "").strip(),
            "address": (data.get("address") or "").strip(),
            "is_main_branch": bool(data.get("is_main_branch", False)),
            "is_active": bool(data.get("is_active", True)),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._branches[bid] = record
        return record

    def update_branch(self, branch_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        record = self._branches.get(branch_id)
        if not record:
            return None
        for key, value in updates.items():
            if value is not None and key not in ("id", "restaurant_id", "created_at"):
                record[key] = value
        return record

# Global singleton repository
branch_repository = BranchRepository()
