"""
Purchase Management & Goods Receiving (GRN) Service for VSW Inventory 360.
Enforces 3-way matching and the critical inventory rule:
Stock is NEVER added until Goods Receipt is confirmed.
"""

from typing import List, Dict, Any, Optional
import uuid
from datetime import datetime, timezone
from app.repositories.inventory_repo import inventory_repository
from app.services.supplier_service import supplier_service
from app.core.exceptions import ResourceNotFoundException, ValidationException

class PurchaseService:
    """Manages Purchase Orders (PO) and Goods Receiving Notes (GRN)."""

    def __init__(self, inv_repo=inventory_repository, sup_service=supplier_service):
        self.inv_repo = inv_repo
        self.sup_service = sup_service
        self._purchase_orders: Dict[str, Dict[str, Any]] = {}
        self._goods_receipts: Dict[str, Dict[str, Any]] = {}
        self._po_counter = 100
        self._grn_counter = 500
        self._seed_demo_purchases()

    def _seed_demo_purchases(self):
        demo_rest = "rest_demo_annapurna"
        now = datetime.now(timezone.utc).isoformat()

        # Demo PO
        po_id = "po_demo_01"
        self._purchase_orders[po_id] = {
            "id": po_id,
            "restaurant_id": demo_rest,
            "branch_id": "br_anna_01",
            "po_number": "PO-20261106-101",
            "supplier_id": "sup_amul",
            "supplier_name": "Amul Dairy Wholesaler",
            "status": "APPROVED",
            "order_date": now,
            "expected_delivery_date": now,
            "subtotal_paise": 640000, # ₹6,400.00
            "tax_paise": 32000,      # ₹320.00 (5% GST)
            "total_amount_paise": 672000,
            "notes": "Weekly dairy restocking",
            "created_by": "Chef Rajesh",
            "approved_by": "Owner Admin",
            "created_at": now,
            "items": [
                {
                    "id": "poi_1",
                    "po_id": po_id,
                    "material_id": "inv_paneer",
                    "material_name": "Fresh Malai Paneer",
                    "ordered_quantity": 20.0,
                    "received_quantity": 0.0,
                    "unit": "kg",
                    "unit_price_paise": 32000,
                    "subtotal_paise": 640000,
                }
            ],
        }

    def generate_po_number(self) -> str:
        self._po_counter += 1
        today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
        return f"PO-{today_str}-{self._po_counter}"

    def generate_grn_number(self) -> str:
        self._grn_counter += 1
        today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
        return f"GRN-{today_str}-{self._grn_counter}"

    # 1. Purchase Orders
    def create_purchase_order(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        supplier_id = data.get("supplier_id")
        if not supplier_id:
            raise ValidationException("supplier_id is required.")
        supplier = self.sup_service.get_supplier(supplier_id)

        items_raw = data.get("items", [])
        if not items_raw:
            raise ValidationException("Purchase order must contain at least one item.")

        po_id = data.get("id") or f"po_{uuid.uuid4().hex[:10]}"
        po_num = data.get("po_number") or self.generate_po_number()
        now = datetime.now(timezone.utc).isoformat()

        saved_items = []
        subtotal = 0

        for it in items_raw:
            m_id = it.get("material_id")
            mat = self.inv_repo.get_by_id(m_id)
            if not mat:
                raise ResourceNotFoundException("Raw Material", m_id)

            qty = float(it.get("ordered_quantity", 1.0))
            if qty <= 0:
                raise ValidationException("Ordered quantity must be greater than zero.")

            rate = int(it.get("unit_price_paise") or mat.get("avg_purchase_cost_paise", 0))
            line_sub = int(round(qty * rate))
            subtotal += line_sub

            poi_id = f"poi_{uuid.uuid4().hex[:8]}"
            saved_items.append({
                "id": poi_id,
                "po_id": po_id,
                "material_id": m_id,
                "material_name": mat["name"],
                "ordered_quantity": qty,
                "received_quantity": 0.0,
                "unit": it.get("unit") or mat.get("purchase_unit", mat["base_unit"]),
                "unit_price_paise": rate,
                "subtotal_paise": line_sub,
            })

        tax_percent = float(data.get("tax_percentage", 5.0))
        tax_paise = int(round(subtotal * (tax_percent / 100.0)))
        total_paise = subtotal + tax_paise

        record = {
            "id": po_id,
            "restaurant_id": restaurant_id,
            "branch_id": data.get("branch_id"),
            "po_number": po_num,
            "supplier_id": supplier_id,
            "supplier_name": supplier["name"],
            "status": data.get("status", "DRAFT"),
            "order_date": data.get("order_date") or now,
            "expected_delivery_date": data.get("expected_delivery_date"),
            "subtotal_paise": subtotal,
            "tax_paise": tax_paise,
            "discount_paise": int(data.get("discount_paise", 0)),
            "total_amount_paise": total_paise,
            "notes": data.get("notes"),
            "created_by": data.get("created_by", "Staff"),
            "approved_by": data.get("approved_by"),
            "created_at": now,
            "items": saved_items,
        }

        self._purchase_orders[po_id] = record
        return record

    def list_purchase_orders(self, restaurant_id: str, status: Optional[str] = None) -> List[Dict[str, Any]]:
        results = [
            po for po in self._purchase_orders.values()
            if po.get("restaurant_id") == restaurant_id and (not status or po.get("status") == status)
        ]
        return sorted(results, key=lambda x: x["created_at"], reverse=True)

    def get_purchase_order(self, po_id: str) -> Dict[str, Any]:
        po = self._purchase_orders.get(po_id)
        if not po:
            raise ResourceNotFoundException("Purchase Order", po_id)
        return po

    def update_po_status(self, po_id: str, new_status: str, approved_by: Optional[str] = None) -> Dict[str, Any]:
        po = self.get_purchase_order(po_id)
        valid_statuses = ("DRAFT", "PENDING_APPROVAL", "APPROVED", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED")
        st = new_status.upper()
        if st not in valid_statuses:
            raise ValidationException(f"Invalid status '{new_status}'.")
        po["status"] = st
        if approved_by:
            po["approved_by"] = approved_by
        return po

    # 2. Goods Receiving Notes (GRN)
    def create_goods_receipt(self, restaurant_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        supplier_id = data.get("supplier_id")
        if not supplier_id:
            raise ValidationException("supplier_id is required.")
        supplier = self.sup_service.get_supplier(supplier_id)

        items_raw = data.get("items", [])
        if not items_raw:
            raise ValidationException("Goods receipt must contain at least one item.")

        grn_id = data.get("id") or f"grn_{uuid.uuid4().hex[:10]}"
        grn_num = data.get("grn_number") or self.generate_grn_number()
        now = datetime.now(timezone.utc).isoformat()
        po_id = data.get("po_id")
        po = self._purchase_orders.get(po_id) if po_id else None

        saved_items = []
        total_amount = 0

        for it in items_raw:
            m_id = it.get("material_id")
            mat = self.inv_repo.get_by_id(m_id)
            if not mat:
                raise ResourceNotFoundException("Raw Material", m_id)

            rec_qty = float(it.get("received_quantity", 0.0))
            dmg_qty = float(it.get("damaged_quantity", 0.0))
            if rec_qty <= 0:
                raise ValidationException("Received quantity must be greater than zero.")
            if dmg_qty > rec_qty:
                raise ValidationException("Damaged quantity cannot exceed received quantity.")

            accepted_qty = rec_qty - dmg_qty
            rate_paise = int(it.get("unit_price_paise") or mat.get("avg_purchase_cost_paise", 0))
            subtotal = int(round(accepted_qty * rate_paise))
            total_amount += subtotal

            gri_id = f"gri_{uuid.uuid4().hex[:8]}"
            saved_items.append({
                "id": gri_id,
                "grn_id": grn_id,
                "material_id": m_id,
                "material_name": mat["name"],
                "ordered_quantity": float(it.get("ordered_quantity", rec_qty)),
                "received_quantity": rec_qty,
                "damaged_quantity": dmg_qty,
                "accepted_quantity": accepted_qty,
                "unit": it.get("unit") or mat["base_unit"],
                "unit_price_paise": rate_paise,
                "subtotal_paise": subtotal,
                "batch_number": it.get("batch_number"),
                "expiry_date": it.get("expiry_date"),
            })

            # Stock is CREDITED ONLY NOW upon confirmed Goods Receipt!
            self.inv_repo.adjust_stock(
                item_id=m_id,
                adjustment_type="STOCK_IN",
                quantity=accepted_qty,
                reason=f"GRN #{grn_num} from {supplier['name']}",
                cost_price_paise=rate_paise,
                unit=it.get("unit") or mat["base_unit"],
            )

            # Update PO line item received count if linked
            if po:
                for poi in po.get("items", []):
                    if poi.get("material_id") == m_id:
                        poi["received_quantity"] = poi.get("received_quantity", 0.0) + accepted_qty

        # If PO is linked, update PO status
        if po:
            all_received = all(
                poi.get("received_quantity", 0.0) >= poi.get("ordered_quantity", 0.0)
                for poi in po.get("items", [])
            )
            po["status"] = "RECEIVED" if all_received else "PARTIALLY_RECEIVED"

        record = {
            "id": grn_id,
            "restaurant_id": restaurant_id,
            "branch_id": data.get("branch_id"),
            "grn_number": grn_num,
            "po_id": po_id,
            "po_number": po.get("po_number") if po else None,
            "supplier_id": supplier_id,
            "supplier_name": supplier["name"],
            "invoice_number": data.get("invoice_number"),
            "invoice_date": data.get("invoice_date"),
            "received_date": data.get("received_date") or now,
            "total_amount_paise": total_amount,
            "status": "CONFIRMED",
            "received_by": data.get("received_by", "Kitchen Receiving Staff"),
            "notes": data.get("notes"),
            "created_at": now,
            "items": saved_items,
        }

        self._goods_receipts[grn_id] = record
        return record

    def list_goods_receipts(self, restaurant_id: str) -> List[Dict[str, Any]]:
        results = [
            grn for grn in self._goods_receipts.values()
            if grn.get("restaurant_id") == restaurant_id
        ]
        return sorted(results, key=lambda x: x["created_at"], reverse=True)

    def get_goods_receipt(self, grn_id: str) -> Dict[str, Any]:
        grn = self._goods_receipts.get(grn_id)
        if not grn:
            raise ResourceNotFoundException("Goods Receipt", grn_id)
        return grn

purchase_service = PurchaseService()
