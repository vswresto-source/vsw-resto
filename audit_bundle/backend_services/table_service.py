"""
Business logic service for Table management and QR Code resolution.
Handles cryptographic QR verification for customer table ordering.
"""

from typing import List, Dict, Any, Optional
from app.repositories.table_repo import table_repository
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class TableService:
    """Manages dining tables and QR code verification for customers."""

    def __init__(self, table_repo=table_repository, rest_repo=restaurant_repository):
        self.table_repo = table_repo
        self.rest_repo = rest_repo

    def list_tables(self, restaurant_id: str, branch_id: Optional[str] = None) -> List[Dict[str, Any]]:
        tables = self.table_repo.list_tables(restaurant_id, branch_id)
        # Enrich with full QR scan URL
        for t in tables:
            t["qr_scan_url"] = f"/?restId={t['restaurant_id']}&table={t['table_number']}&qrToken={t['qr_token']}"
        return tables

    def create_table(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        table_num = str(data.get("table_number", "")).strip()
        if not table_num:
            raise ValidationException("table_number is required.")
        
        # Check duplicate table number in same restaurant
        existing_tables = self.table_repo.list_tables(restaurant_id, data.get("branch_id"))
        for t in existing_tables:
            if t["table_number"].lower() == table_num.lower():
                raise ValidationException(f"Table number '{table_num}' already exists in this section/branch.")

        data["restaurant_id"] = restaurant_id
        new_table = self.table_repo.create(data)
        new_table["qr_scan_url"] = f"/?restId={new_table['restaurant_id']}&table={new_table['table_number']}&qrToken={new_table['qr_token']}"
        return new_table

    def get_table(self, table_id: str) -> Dict[str, Any]:
        table = self.table_repo.get_by_id(table_id)
        if not table:
            raise ResourceNotFoundException("Table", table_id)
        table["qr_scan_url"] = f"/?restId={table['restaurant_id']}&table={table['table_number']}&qrToken={table['qr_token']}"
        return table

    def resolve_qr_token(self, qr_token: str) -> Dict[str, Any]:
        """Resolves a customer QR code scan securely into restaurant and table metadata."""
        clean_token = qr_token.strip()
        table = self.table_repo.get_by_qr_token(clean_token)
        if not table or not table.get("is_active"):
            raise ResourceNotFoundException("QR Code Token", clean_token)

        restaurant = self.rest_repo.get_by_id(table["restaurant_id"])
        if not restaurant or not restaurant.get("is_active"):
            raise ValidationException("The restaurant for this QR code is currently inactive or closed.")

        return {
            "valid": True,
            "restaurant_id": restaurant["id"],
            "restaurant_name": restaurant["name"],
            "branch_id": table.get("branch_id"),
            "table_id": table["id"],
            "table_number": table["table_number"],
            "section": table["section"],
            "currency": restaurant.get("currency", "INR"),
            "gst_percentage": restaurant.get("gst_percentage", 5.0),
            "payment_policy": restaurant.get("payment_policy", "hybrid"),
            "phonepe_upi_vpa": restaurant.get("phonepe_upi_vpa"),
        }

    def regenerate_qr(self, table_id: str) -> Dict[str, Any]:
        table = self.table_repo.regenerate_qr_token(table_id)
        if not table:
            raise ResourceNotFoundException("Table", table_id)
        table["qr_scan_url"] = f"/?restId={table['restaurant_id']}&table={table['table_number']}&qrToken={table['qr_token']}"
        return table

table_service = TableService()
