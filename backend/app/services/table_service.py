"""
Business logic service for Table management and QR Code resolution.
Handles cryptographic QR verification for customer table ordering.
"""

import logging
from typing import List, Dict, Any, Optional, Tuple
from app.core.config import settings
from app.repositories.table_repo import table_repository
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException
from app.integrations.firebase_firestore import get_firestore_client

logger = logging.getLogger(__name__)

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

        firestore_database_id = settings.FIREBASE_FIRESTORE_DATABASE_ID
        is_demo_table = table and table.get("restaurant_id") == "rest_demo_annapurna"
        if firestore_database_id and not is_demo_table:
            firestore_records = self._find_firestore_qr_record(
                clean_token,
                firestore_database_id,
            )
            if not firestore_records:
                raise ResourceNotFoundException("QR Code Token", clean_token)

            table_data, restaurant_data = firestore_records
            table = self.table_repo.cache_verified_firestore_record(table_data)
            self.rest_repo.cache_verified_firestore_record(restaurant_data)
            restaurant = restaurant_data
        else:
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

    @staticmethod
    def _find_firestore_qr_record(
        qr_token: str,
        database_id: str,
    ) -> Optional[Tuple[Dict[str, Any], Dict[str, Any]]]:
        db = get_firestore_client(database_id)
        if db is None:
            return None
        table_matches = list(
            db.collection("tables")
            .where("qrToken", "==", qr_token)
            .limit(2)
            .stream()
        )
        if not table_matches:
            return None
        if len(table_matches) > 1:
            logger.error("Firestore QR verification failed (category=duplicate_qr_token).")
            raise ValidationException("This QR token is not uniquely registered.")

        table_snapshot = table_matches[0]
        firestore_table = table_snapshot.to_dict() or {}
        restaurant_id = firestore_table.get("restaurantId")
        table_number = firestore_table.get("tableNumber")
        if (
            firestore_table.get("qrToken") != qr_token
            or firestore_table.get("isActive") is not True
            or not isinstance(restaurant_id, str)
            or not restaurant_id
            or table_number is None
        ):
            return None

        restaurant_snapshot = db.collection("restaurants").document(restaurant_id).get()
        if not restaurant_snapshot.exists:
            return None

        firestore_restaurant = restaurant_snapshot.to_dict() or {}
        if firestore_restaurant.get("isActive") is not True:
            return None

        restaurant = {
            "id": restaurant_id,
            "name": firestore_restaurant.get("name", ""),
            "tagline": firestore_restaurant.get("tagline"),
            "currency": firestore_restaurant.get("currency", "INR"),
            "gst_percentage": float(firestore_restaurant.get("gstPercentage", 5.0)),
            "payment_policy": firestore_restaurant.get("paymentPolicy", "hybrid"),
            "phonepe_upi_vpa": firestore_restaurant.get("phonePeUpiVpa"),
            "phonepe_merchant_id": firestore_restaurant.get("phonePeMerchantId"),
            "is_active": True,
            "is_demo": bool(firestore_restaurant.get("isDemo", False)),
        }
        table = {
            "id": table_snapshot.id,
            "restaurant_id": restaurant_id,
            "branch_id": firestore_table.get("branchId"),
            "table_number": str(table_number),
            "capacity": int(firestore_table.get("capacity") or 4),
            "section": firestore_table.get("section") or "Main Dining",
            "qr_token": qr_token,
            "is_active": True,
        }
        return table, restaurant

    def regenerate_qr(self, table_id: str) -> Dict[str, Any]:
        table = self.table_repo.regenerate_qr_token(table_id)
        if not table:
            raise ResourceNotFoundException("Table", table_id)
        table["qr_scan_url"] = f"/?restId={table['restaurant_id']}&table={table['table_number']}&qrToken={table['qr_token']}"
        return table

table_service = TableService()
