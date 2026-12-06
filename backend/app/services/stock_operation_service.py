"""
Stock Operations Service for VSW Inventory 360.
Covers Wastage Management, Physical Stock Counting Audits, and Branch-to-Branch Transfers.
"""

from typing import List, Dict, Any, Optional
import uuid
from datetime import datetime, timezone
from app.repositories.inventory_repo import inventory_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class StockOperationService:
    """Manages wastage vouchers, physical stock reconciliations, and inter-branch transfers."""

    def __init__(self, inv_repo=inventory_repository):
        self.inv_repo = inv_repo
        self._wastage_entries: Dict[str, Dict[str, Any]] = {}
        self._stock_counts: Dict[str, Dict[str, Any]] = {}
        self._transfers: Dict[str, Dict[str, Any]] = {}
        self._transfer_counter = 100
        self._count_counter = 10

    # 1. Wastage Management
    def record_wastage(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        material_id = data.get("material_id")
        mat = self.inv_repo.get_by_id(material_id)
        if not mat:
            raise ResourceNotFoundException("Raw Material", material_id)

        qty = float(data.get("quantity", 0.0))
        if qty <= 0:
            raise ValidationException("Wastage quantity must be greater than zero.")

        w_id = f"wst_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()
        reason = data.get("reason", "SPOILED")
        cost_per_unit = mat.get("avg_purchase_cost_paise", 0)
        est_cost_paise = int(round(qty * cost_per_unit))

        # Deduct from stock
        updated_mat = self.inv_repo.adjust_stock(
            item_id=material_id,
            adjustment_type="WASTAGE",
            quantity=qty,
            reason=f"Wastage: {reason} - {data.get('notes', '')}",
            unit=data.get("unit") or mat["base_unit"],
        )

        record = {
            "id": w_id,
            "restaurant_id": restaurant_id,
            "branch_id": data.get("branch_id"),
            "material_id": material_id,
            "material_name": mat["name"],
            "quantity": qty,
            "unit": data.get("unit") or mat["base_unit"],
            "estimated_cost_paise": est_cost_paise,
            "estimated_cost_inr": est_cost_paise / 100.0,
            "reason": reason,
            "reported_by": data.get("reported_by", "Kitchen Staff"),
            "status": "APPROVED",
            "notes": data.get("notes"),
            "created_at": now,
            "stock_remaining": updated_mat["current_stock"],
        }

        self._wastage_entries[w_id] = record
        return record

    def list_wastage(self, restaurant_id: str) -> List[Dict[str, Any]]:
        results = [
            w for w in self._wastage_entries.values()
            if w.get("restaurant_id") == restaurant_id
        ]
        return sorted(results, key=lambda x: x["created_at"], reverse=True)

    # 2. Physical Stock Counting & Audits
    def start_stock_count_session(self, restaurant_id: str, branch_id: Optional[str] = None, counted_by: Optional[str] = None) -> Dict[str, Any]:
        self._count_counter += 1
        today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
        session_num = f"CNT-{today_str}-{self._count_counter}"
        session_id = f"cnt_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()

        # Snapshot current theoretical stock for all active items
        active_items = self.inv_repo.list_items(restaurant_id)
        items_snapshot = []
        for it in active_items:
            items_snapshot.append({
                "material_id": it["id"],
                "material_name": it["name"],
                "theoretical_stock": float(it["current_stock"]),
                "physical_stock": float(it["current_stock"]), # Default to theoretical until counted
                "variance_quantity": 0.0,
                "variance_cost_paise": 0,
                "unit": it["base_unit"],
                "unit_cost_paise": it["avg_purchase_cost_paise"],
            })

        record = {
            "id": session_id,
            "restaurant_id": restaurant_id,
            "branch_id": branch_id,
            "session_number": session_num,
            "status": "IN_PROGRESS",
            "started_at": now,
            "completed_at": None,
            "counted_by": counted_by or "Inventory Auditor",
            "variance_total_paise": 0,
            "variance_total_inr": 0.0,
            "items": items_snapshot,
        }

        self._stock_counts[session_id] = record
        return record

    def record_physical_counts(self, session_id: str, counts: List[Dict[str, Any]]) -> Dict[str, Any]:
        session = self._stock_counts.get(session_id)
        if not session:
            raise ResourceNotFoundException("Stock Count Session", session_id)
        if session["status"] == "APPROVED":
            raise ValidationException("Cannot modify an approved stock count session.")

        items_map = {it["material_id"]: it for it in session["items"]}
        total_variance_paise = 0

        for c in counts:
            m_id = c["material_id"]
            if m_id in items_map:
                phys = float(c["physical_stock"])
                theo = items_map[m_id]["theoretical_stock"]
                var_qty = round(phys - theo, 4)
                unit_cost = items_map[m_id]["unit_cost_paise"]
                var_cost = int(round(var_qty * unit_cost))

                items_map[m_id]["physical_stock"] = phys
                items_map[m_id]["variance_quantity"] = var_qty
                items_map[m_id]["variance_cost_paise"] = var_cost
                total_variance_paise += var_cost

        session["variance_total_paise"] = total_variance_paise
        session["variance_total_inr"] = total_variance_paise / 100.0
        session["status"] = "SUBMITTED"
        return session

    def approve_stock_count_session(self, session_id: str, approved_by: Optional[str] = None) -> Dict[str, Any]:
        session = self._stock_counts.get(session_id)
        if not session:
            raise ResourceNotFoundException("Stock Count Session", session_id)
        if session["status"] == "APPROVED":
            return session

        # Post adjustments to inventory repository
        for it in session["items"]:
            var_qty = it["variance_quantity"]
            if var_qty != 0:
                # AUDIT sets stock to physical counted stock
                self.inv_repo.adjust_stock(
                    item_id=it["material_id"],
                    adjustment_type="AUDIT",
                    quantity=it["physical_stock"],
                    reason=f"Stock Audit #{session['session_number']} Variance Adjustment ({var_qty:+})",
                    unit=it["unit"],
                )

        session["status"] = "APPROVED"
        session["completed_at"] = datetime.now(timezone.utc).isoformat()
        session["approved_by"] = approved_by or "Manager"
        return session

    def list_stock_counts(self, restaurant_id: str) -> List[Dict[str, Any]]:
        results = [
            c for c in self._stock_counts.values()
            if c.get("restaurant_id") == restaurant_id
        ]
        return sorted(results, key=lambda x: x["started_at"], reverse=True)

    # 3. Stock Transfers (Branch to Branch / Central Kitchen to Outlet)
    def create_transfer_request(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        from_b = data.get("from_branch_id")
        to_b = data.get("to_branch_id")
        if not from_b or not to_b:
            raise ValidationException("from_branch_id and to_branch_id are required.")
        if from_b == to_b:
            raise ValidationException("Source and destination branch cannot be identical.")

        items_raw = data.get("items", [])
        if not items_raw:
            raise ValidationException("Transfer must include at least one material item.")

        self._transfer_counter += 1
        today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
        t_num = f"TRF-{today_str}-{self._transfer_counter}"
        t_id = f"trf_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()

        saved_items = []
        for it in items_raw:
            m_id = it.get("material_id")
            mat = self.inv_repo.get_by_id(m_id)
            if not mat:
                raise ResourceNotFoundException("Raw Material", m_id)

            req_qty = float(it.get("requested_quantity", 1.0))
            if req_qty <= 0:
                raise ValidationException("Requested quantity must be positive.")

            saved_items.append({
                "material_id": m_id,
                "material_name": mat["name"],
                "requested_quantity": req_qty,
                "dispatched_quantity": 0.0,
                "received_quantity": 0.0,
                "damaged_quantity": 0.0,
                "unit": it.get("unit") or mat["base_unit"],
            })

        record = {
            "id": t_id,
            "restaurant_id": restaurant_id,
            "from_branch_id": from_b,
            "to_branch_id": to_b,
            "transfer_number": t_num,
            "status": "REQUESTED",
            "request_date": now,
            "dispatch_date": None,
            "receive_date": None,
            "requested_by": data.get("requested_by", "Outlet Manager"),
            "dispatched_by": None,
            "received_by": None,
            "notes": data.get("notes"),
            "items": saved_items,
            "created_at": now,
        }

        self._transfers[t_id] = record
        return record

    def dispatch_transfer(self, transfer_id: str, dispatched_by: Optional[str] = None) -> Dict[str, Any]:
        t = self._transfers.get(transfer_id)
        if not t:
            raise ResourceNotFoundException("Stock Transfer", transfer_id)
        if t["status"] not in ("REQUESTED", "APPROVED"):
            raise ValidationException(f"Cannot dispatch transfer in status '{t['status']}'.")

        # Deduct items from source inventory
        for it in t["items"]:
            qty = it["requested_quantity"]
            it["dispatched_quantity"] = qty
            self.inv_repo.adjust_stock(
                item_id=it["material_id"],
                adjustment_type="STOCK_OUT",
                quantity=qty,
                reason=f"Transfer #{t['transfer_number']} Dispatch to Branch {t['to_branch_id']}",
                unit=it["unit"],
            )

        t["status"] = "DISPATCHED"
        t["dispatch_date"] = datetime.now(timezone.utc).isoformat()
        t["dispatched_by"] = dispatched_by or "Central Kitchen Dispatcher"
        return t

    def receive_transfer(self, transfer_id: str, received_data: List[Dict[str, Any]], received_by: Optional[str] = None) -> Dict[str, Any]:
        t = self._transfers.get(transfer_id)
        if not t:
            raise ResourceNotFoundException("Stock Transfer", transfer_id)
        if t["status"] != "DISPATCHED":
            raise ValidationException("Transfer must be in DISPATCHED status to receive.")

        data_map = {r["material_id"]: r for r in received_data}
        for it in t["items"]:
            m_id = it["material_id"]
            rec_info = data_map.get(m_id, {})
            rec_qty = float(rec_info.get("received_quantity", it["dispatched_quantity"]))
            dmg_qty = float(rec_info.get("damaged_quantity", 0.0))
            accepted_qty = max(0.0, rec_qty - dmg_qty)

            it["received_quantity"] = rec_qty
            it["damaged_quantity"] = dmg_qty

            # Add accepted stock to destination inventory
            if accepted_qty > 0:
                self.inv_repo.adjust_stock(
                    item_id=m_id,
                    adjustment_type="STOCK_IN",
                    quantity=accepted_qty,
                    reason=f"Transfer #{t['transfer_number']} Intake from Branch {t['from_branch_id']}",
                    unit=it["unit"],
                )

        t["status"] = "RECEIVED"
        t["receive_date"] = datetime.now(timezone.utc).isoformat()
        t["received_by"] = received_by or "Outlet Receiver"
        return t

    def list_transfers(self, restaurant_id: str) -> List[Dict[str, Any]]:
        results = [
            t for t in self._transfers.values()
            if t.get("restaurant_id") == restaurant_id
        ]
        return sorted(results, key=lambda x: x["created_at"], reverse=True)

stock_operation_service = StockOperationService()
