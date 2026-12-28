"""
Repository for Restaurant Tables and Cryptographic QR Tokens.
Generates unguessable URL-safe tokens for customer QR table scanning.
"""

import uuid
import secrets
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

from app.repositories.restaurant_repo import DEMO_BRANCH_ID, DEMO_RESTAURANT_ID

class TableRepository:
    """Manages physical restaurant tables and unguessable customer QR tokens."""

    def __init__(self):
        self._tables: Dict[str, Dict[str, Any]] = {}
        self._token_to_table_id: Dict[str, str] = {}
        self._seed_demo_tables()

    def _seed_demo_tables(self):
        sample_tables = [
            ("1", 2, "Main Dining", "qr_anna_tbl_01_secure98x"),
            ("2", 4, "Main Dining", "qr_anna_tbl_02_secure77k"),
            ("3", 4, "Garden Courtyard", "qr_anna_tbl_03_secure34q"),
            ("4", 6, "Garden Courtyard", "qr_anna_tbl_04_secure12w"),
            ("5", 8, "AC Family Section", "qr_anna_tbl_05_secure55m"),
            ("6", 2, "Window Side", "qr_anna_tbl_06_secure69p"),
            ("7", 4, "Window Side", "qr_anna_tbl_07_secure81z"),
            ("8", 4, "Main Dining", "qr_anna_tbl_08_secure42v"),
        ]

        now = datetime.now(timezone.utc).isoformat()
        for tbl_num, capacity, section, token in sample_tables:
            tbl_id = f"tbl_anna_{tbl_num.zfill(2)}"
            record = {
                "id": tbl_id,
                "restaurant_id": DEMO_RESTAURANT_ID,
                "branch_id": DEMO_BRANCH_ID,
                "table_number": tbl_num,
                "capacity": capacity,
                "section": section,
                "qr_token": token,
                "is_active": True,
                "created_at": now,
            }
            self._tables[tbl_id] = record
            self._token_to_table_id[token] = tbl_id

    def list_tables(self, restaurant_id: str, branch_id: Optional[str] = None) -> List[Dict[str, Any]]:
        results = []
        for tbl in self._tables.values():
            if tbl.get("restaurant_id") == restaurant_id and tbl.get("is_active"):
                if branch_id and tbl.get("branch_id") != branch_id:
                    continue
                results.append(tbl)
        # Sort by table_number naturally
        return sorted(results, key=lambda x: str(x.get("table_number", "")))

    def get_by_id(self, table_id: str) -> Optional[Dict[str, Any]]:
        return self._tables.get(table_id)

    def get_by_qr_token(self, qr_token: str) -> Optional[Dict[str, Any]]:
        tbl_id = self._token_to_table_id.get(qr_token)
        if tbl_id:
            return self._tables.get(tbl_id)
        # Direct fallback scan
        for tbl in self._tables.values():
            if tbl.get("qr_token") == qr_token:
                return tbl
        return None

    def cache_verified_firestore_record(self, data: Dict[str, Any]) -> Dict[str, Any]:
        table_id = str(data["id"])
        qr_token = str(data["qr_token"])
        previous = self._tables.get(table_id)
        if previous:
            previous_token = previous.get("qr_token")
            if previous_token and self._token_to_table_id.get(previous_token) == table_id:
                del self._token_to_table_id[previous_token]

        record = dict(data)
        record["id"] = table_id
        record["qr_token"] = qr_token
        self._tables[table_id] = record
        self._token_to_table_id[qr_token] = table_id
        return record

    def create(self, data: Dict[str, Any]) -> Dict[str, Any]:
        table_id = data.get("id") or f"tbl_{uuid.uuid4().hex[:10]}"
        # Generate unguessable 22-char base64 token
        qr_token = data.get("qr_token") or f"qr_{secrets.token_urlsafe(16)}"
        now = datetime.now(timezone.utc).isoformat()

        record = {
            "id": table_id,
            "restaurant_id": data["restaurant_id"],
            "branch_id": data.get("branch_id"),
            "table_number": str(data["table_number"]),
            "capacity": int(data.get("capacity", 4)),
            "section": data.get("section", "Main Dining"),
            "qr_token": qr_token,
            "is_active": True,
            "created_at": now,
        }
        self._tables[table_id] = record
        self._token_to_table_id[qr_token] = table_id
        return record

    def update(self, table_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        record = self._tables.get(table_id)
        if not record:
            return None
        for key, value in updates.items():
            if value is not None and key not in ("id", "restaurant_id", "qr_token", "created_at"):
                record[key] = value
        return record

    def regenerate_qr_token(self, table_id: str) -> Optional[Dict[str, Any]]:
        record = self._tables.get(table_id)
        if not record:
            return None
        old_token = record.get("qr_token")
        if old_token and old_token in self._token_to_table_id:
            del self._token_to_table_id[old_token]
        new_token = f"qr_{secrets.token_urlsafe(16)}"
        record["qr_token"] = new_token
        self._token_to_table_id[new_token] = table_id
        return record

# Global singleton repository
table_repository = TableRepository()
