"""
Business logic service for Restaurant Branch management.
"""

from typing import List, Dict, Any, Optional
from app.repositories.branch_repo import branch_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class BranchService:
    """Manages multi-unit branch locations and unique codes."""

    def __init__(self, repo=branch_repository):
        self.repo = repo

    def list_branches(self, restaurant_id: str, active_only: bool = True) -> List[Dict[str, Any]]:
        return self.repo.list_branches(restaurant_id, active_only)

    def get_branch(self, branch_id: str) -> Dict[str, Any]:
        branch = self.repo.get_by_id(branch_id)
        if not branch:
            raise ResourceNotFoundException("Branch", branch_id)
        return branch

    def create_branch(self, restaurant_id_or_data: Any, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if isinstance(restaurant_id_or_data, dict) and data is None:
            data = dict(restaurant_id_or_data)
            restaurant_id = data.get("restaurant_id", "rest_demo_annapurna")
        else:
            restaurant_id = str(restaurant_id_or_data)
            data = dict(data or {})

        name = data.get("name", "").strip()
        code = data.get("branch_code", "").strip().upper()
        if not name:
            raise ValidationException("Branch name is required.")
        if not code:
            raise ValidationException("branch_code is required.")

        existing = self.repo.get_by_code(restaurant_id, code)
        if existing:
            raise ValidationException(f"Branch code '{code}' already in use by {existing.get('name')}.")

        data["restaurant_id"] = restaurant_id
        return self.repo.create_branch(data)

    def update_branch(self, branch_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updated = self.repo.update_branch(branch_id, updates)
        if not updated:
            raise ResourceNotFoundException("Branch", branch_id)
        return updated

branch_service = BranchService()
