"""
SQLAlchemy 2.0 ORM models for VSW Inventory 360.
Covers Units, Unit Conversions, Categories, Raw Materials, Suppliers, and Stock Balances.
All monetary amounts are in strict integer paise.
Quantities use Numeric(14, 4) for high-precision decimal operations.
"""

from typing import Optional
from datetime import datetime, timezone

try:
    from sqlalchemy import Column, String, Boolean, Integer, Numeric, Text, ForeignKey, UniqueConstraint, Index
    from sqlalchemy.orm import relationship
    from app.database.session import Base
    from app.models.base import BaseModelMixin, TenantScopedMixin

    class InventoryUnit(Base, BaseModelMixin):
        """
        Master unit definition (e.g. kg, g, ltr, ml, pcs, box, pkt, btl).
        Dimension classifies unit into MASS, VOLUME, or COUNT.
        """
        __tablename__ = "inventory_units"

        code = Column(String(16), unique=True, nullable=False, index=True) # e.g. "kg", "g", "ltr"
        name = Column(String(64), nullable=False) # e.g. "Kilogram", "Gram"
        dimension = Column(String(16), nullable=False, index=True) # "MASS", "VOLUME", "COUNT"
        is_base_unit = Column(Boolean, default=False, nullable=False)
        symbol = Column(String(8), nullable=False) # "kg", "g", "L"

    class UnitConversion(Base, BaseModelMixin):
        """
        Defines conversion multiplier between units of the same dimension.
        formula: to_quantity = from_quantity * multiplier
        e.g. from 'kg' to 'g', multiplier = 1000.0
        """
        __tablename__ = "unit_conversions"

        from_unit = Column(String(16), ForeignKey("inventory_units.code", ondelete="CASCADE"), nullable=False, index=True)
        to_unit = Column(String(16), ForeignKey("inventory_units.code", ondelete="CASCADE"), nullable=False, index=True)
        multiplier = Column(Numeric(14, 6), nullable=False)

        __table_args__ = (
            UniqueConstraint("from_unit", "to_unit", name="uq_unit_conversion_pair"),
        )

    class InventoryCategory(Base, TenantScopedMixin):
        """
        Categorization of kitchen raw materials (Vegetables, Dairy, Poultry, Dry Goods, Spices, Packaging).
        """
        __tablename__ = "inventory_categories"

        name = Column(String(128), nullable=False)
        description = Column(String(256), nullable=True)
        sort_order = Column(Integer, default=0, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

        raw_materials = relationship("RawMaterial", back_populates="category", cascade="all, delete-orphan")

    class RawMaterial(Base, TenantScopedMixin):
        """
        Master catalog of raw kitchen ingredients.
        Supports multi-unit workflow:
          - base_unit: fundamental storage/accounting unit (e.g. "g" or "kg")
          - purchase_unit: unit in which supplier delivers (e.g. "bag", "box", "kg")
          - consumption_unit: unit specified in recipe BOM (e.g. "g", "ml", "pcs")
        """
        __tablename__ = "raw_materials"

        sku = Column(String(64), nullable=False, index=True)
        name = Column(String(128), nullable=False)
        category_id = Column(String(36), ForeignKey("inventory_categories.id", ondelete="SET NULL"), nullable=True, index=True)
        description = Column(Text, nullable=True)

        base_unit = Column(String(16), ForeignKey("inventory_units.code"), default="kg", nullable=False)
        purchase_unit = Column(String(16), ForeignKey("inventory_units.code"), default="kg", nullable=False)
        consumption_unit = Column(String(16), ForeignKey("inventory_units.code"), default="g", nullable=False)

        # Inventory thresholds in base_unit
        opening_stock = Column(Numeric(14, 4), default=0.0, nullable=False)
        min_stock = Column(Numeric(14, 4), default=5.0, nullable=False) # Alert trigger
        reorder_level = Column(Numeric(14, 4), default=10.0, nullable=False) # Reorder trigger
        max_stock = Column(Numeric(14, 4), default=100.0, nullable=False) # Overstock alert

        # Valuation in strict integer paise per base_unit
        avg_purchase_cost_paise = Column(Integer, default=0, nullable=False)
        last_purchase_cost_paise = Column(Integer, default=0, nullable=False)

        # Physical location & shelf life
        storage_location = Column(String(64), default="Main Kitchen Store", nullable=False) # Walk-in Chiller, Dry Store, Spice Rack
        shelf_life_days = Column(Integer, nullable=True)
        is_perishable = Column(Boolean, default=False, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

        # Relationships
        category = relationship("InventoryCategory", back_populates="raw_materials")
        balances = relationship("StockBalance", back_populates="material", cascade="all, delete-orphan")
        supplier_items = relationship("SupplierItem", back_populates="material", cascade="all, delete-orphan")

        __table_args__ = (
            UniqueConstraint("restaurant_id", "sku", name="uq_restaurant_material_sku"),
        )

    class Supplier(Base, TenantScopedMixin):
        """
        Vendor directory supplying raw materials to the restaurant.
        """
        __tablename__ = "suppliers"

        name = Column(String(128), nullable=False)
        contact_person = Column(String(128), nullable=True)
        phone = Column(String(20), nullable=False)
        email = Column(String(128), nullable=True)
        address = Column(Text, nullable=True)
        gstin = Column(String(20), nullable=True)
        category = Column(String(64), default="General Provisions", nullable=False) # Dairy, Poultry, Fresh Produce
        payment_terms = Column(String(32), default="Net 15", nullable=False) # Cash on Delivery, Net 15, Net 30
        credit_period_days = Column(Integer, default=15, nullable=False)
        bank_details = Column(Text, nullable=True)
        is_active = Column(Boolean, default=True, nullable=False)

        items = relationship("SupplierItem", back_populates="supplier", cascade="all, delete-orphan")

    class SupplierItem(Base, TenantScopedMixin):
        """
        Contracted pricing and supply mapping between supplier and raw material.
        """
        __tablename__ = "supplier_items"

        supplier_id = Column(String(36), ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False, index=True)
        supplier_part_code = Column(String(64), nullable=True)
        unit_price_paise = Column(Integer, nullable=False) # Cost in integer paise per purchase unit
        minimum_order_quantity = Column(Numeric(14, 4), default=1.0, nullable=False)
        lead_time_days = Column(Integer, default=1, nullable=False)
        is_preferred = Column(Boolean, default=False, nullable=False)

        supplier = relationship("Supplier", back_populates="items")
        material = relationship("RawMaterial", back_populates="supplier_items")

        __table_args__ = (
            UniqueConstraint("supplier_id", "material_id", name="uq_supplier_material_map"),
        )

    class StockBalance(Base, TenantScopedMixin):
        """
        Current physical and reserved inventory balance per branch and storage location.
        Always updated atomically via stock movements ledger.
        """
        __tablename__ = "stock_balances"

        branch_id = Column(String(64), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False, index=True)
        storage_location = Column(String(64), default="Main Kitchen Store", nullable=False)
        
        current_stock = Column(Numeric(14, 4), default=0.0, nullable=False)
        allocated_stock = Column(Numeric(14, 4), default=0.0, nullable=False) # Reserved for active kitchen prep
        available_stock = Column(Numeric(14, 4), default=0.0, nullable=False) # current_stock - allocated_stock
        
        valuation_paise = Column(Integer, default=0, nullable=False) # current_stock * avg_purchase_cost_paise
        is_low_stock = Column(Boolean, default=False, nullable=False, index=True)
        is_out_of_stock = Column(Boolean, default=False, nullable=False, index=True)
        last_counted_at = Column(String(64), nullable=True)

        material = relationship("RawMaterial", back_populates="balances")

        __table_args__ = (
            UniqueConstraint("restaurant_id", "branch_id", "material_id", "storage_location", name="uq_branch_material_balance"),
        )

    class PurchaseOrder(Base, TenantScopedMixin):
        """
        Procurement Purchase Order (PO).
        Statuses: DRAFT, PENDING_APPROVAL, APPROVED, ORDERED, PARTIALLY_RECEIVED, RECEIVED, CANCELLED
        """
        __tablename__ = "purchase_orders"

        branch_id = Column(String(64), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True, index=True)
        po_number = Column(String(64), nullable=False, index=True)
        supplier_id = Column(String(36), ForeignKey("suppliers.id", ondelete="RESTRICT"), nullable=False, index=True)
        status = Column(String(32), default="DRAFT", nullable=False, index=True)
        order_date = Column(String(64), nullable=False)
        expected_delivery_date = Column(String(64), nullable=True)
        subtotal_paise = Column(Integer, default=0, nullable=False)
        tax_paise = Column(Integer, default=0, nullable=False)
        discount_paise = Column(Integer, default=0, nullable=False)
        total_amount_paise = Column(Integer, default=0, nullable=False)
        notes = Column(Text, nullable=True)
        created_by = Column(String(128), nullable=True)
        approved_by = Column(String(128), nullable=True)

        items = relationship("PurchaseOrderItem", back_populates="purchase_order", cascade="all, delete-orphan")

    class PurchaseOrderItem(Base, BaseModelMixin):
        """Line items for Purchase Orders."""
        __tablename__ = "purchase_order_items"

        po_id = Column(String(36), ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="RESTRICT"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        ordered_quantity = Column(Numeric(14, 4), nullable=False)
        received_quantity = Column(Numeric(14, 4), default=0.0, nullable=False)
        unit = Column(String(16), nullable=False)
        unit_price_paise = Column(Integer, nullable=False)
        subtotal_paise = Column(Integer, nullable=False)

        purchase_order = relationship("PurchaseOrder", back_populates="items")

    class GoodsReceipt(Base, TenantScopedMixin):
        """
        Goods Receiving Note (GRN) for 3-way matching.
        Stock is ONLY added to stock_balances once status is CONFIRMED.
        """
        __tablename__ = "goods_receipts"

        branch_id = Column(String(64), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True, index=True)
        grn_number = Column(String(64), nullable=False, index=True)
        po_id = Column(String(36), ForeignKey("purchase_orders.id", ondelete="SET NULL"), nullable=True, index=True)
        supplier_id = Column(String(36), ForeignKey("suppliers.id", ondelete="RESTRICT"), nullable=False, index=True)
        invoice_number = Column(String(64), nullable=True)
        invoice_date = Column(String(64), nullable=True)
        received_date = Column(String(64), nullable=False)
        total_amount_paise = Column(Integer, default=0, nullable=False)
        status = Column(String(32), default="CONFIRMED", nullable=False) # DRAFT, CONFIRMED
        received_by = Column(String(128), nullable=True)
        notes = Column(Text, nullable=True)

        items = relationship("GoodsReceiptItem", back_populates="goods_receipt", cascade="all, delete-orphan")

    class GoodsReceiptItem(Base, BaseModelMixin):
        """Line items for Goods Receipts."""
        __tablename__ = "goods_receipt_items"

        grn_id = Column(String(36), ForeignKey("goods_receipts.id", ondelete="CASCADE"), nullable=False, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="RESTRICT"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        ordered_quantity = Column(Numeric(14, 4), default=0.0, nullable=False)
        received_quantity = Column(Numeric(14, 4), nullable=False)
        damaged_quantity = Column(Numeric(14, 4), default=0.0, nullable=False)
        accepted_quantity = Column(Numeric(14, 4), nullable=False) # received - damaged
        unit = Column(String(16), nullable=False)
        unit_price_paise = Column(Integer, nullable=False)
        subtotal_paise = Column(Integer, nullable=False)
        batch_number = Column(String(64), nullable=True)
        expiry_date = Column(String(64), nullable=True)

        goods_receipt = relationship("GoodsReceipt", back_populates="items")

    class Recipe(Base, TenantScopedMixin):
        """
        Bill of Materials (BOM) linking MenuItem to Raw Materials.
        Calculates theoretical ingredient cost per portion.
        """
        __tablename__ = "recipes"

        menu_item_id = Column(String(36), ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
        name = Column(String(128), nullable=False)
        version = Column(Integer, default=1, nullable=False)
        yield_portions = Column(Numeric(14, 4), default=1.0, nullable=False) # Number of servings produced
        prep_loss_percent = Column(Numeric(6, 2), default=0.0, nullable=False) # Preparation loss %
        theoretical_cost_paise = Column(Integer, default=0, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

        ingredients = relationship("RecipeIngredient", back_populates="recipe", cascade="all, delete-orphan")

    class RecipeIngredient(Base, BaseModelMixin):
        """Individual ingredients in a dish Recipe/BOM."""
        __tablename__ = "recipe_ingredients"

        recipe_id = Column(String(36), ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="RESTRICT"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        quantity = Column(Numeric(14, 4), nullable=False) # in consumption_unit (e.g. 150 grams)
        unit = Column(String(16), nullable=False)
        cost_per_unit_paise = Column(Integer, default=0, nullable=False)
        subtotal_cost_paise = Column(Integer, default=0, nullable=False)

        recipe = relationship("Recipe", back_populates="ingredients")

    class StockMovement(Base, TenantScopedMixin):
        """
        Immutable double-entry stock ledger.
        Every stock-changing event generates an auditable row.
        """
        __tablename__ = "stock_movements"

        branch_id = Column(String(64), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        movement_type = Column(String(32), nullable=False, index=True) # PURCHASE_RECEIPT, ORDER_CONSUMPTION, ORDER_CANCELLATION_REVERSAL, WASTAGE, STOCK_COUNT_ADJUSTMENT, TRANSFER_OUT, TRANSFER_IN
        quantity = Column(Numeric(14, 4), nullable=False) # positive for in, negative for out
        unit = Column(String(16), nullable=False)
        unit_cost_paise = Column(Integer, default=0, nullable=False)
        total_cost_paise = Column(Integer, default=0, nullable=False)
        stock_before = Column(Numeric(14, 4), nullable=False)
        stock_after = Column(Numeric(14, 4), nullable=False)
        reference_type = Column(String(32), nullable=True) # PO, GRN, ORDER, WASTAGE, COUNT, TRANSFER
        reference_id = Column(String(64), nullable=True, index=True)
        notes = Column(Text, nullable=True)
        recorded_by = Column(String(128), nullable=True)

    class WastageEntry(Base, TenantScopedMixin):
        """
        Formal kitchen wastage vouchers.
        Reasons: EXPIRED, SPOILED, PREPARATION_LOSS, OVERPRODUCTION, ACCIDENTAL_DAMAGE, OTHER
        """
        __tablename__ = "wastage_entries"

        branch_id = Column(String(64), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        quantity = Column(Numeric(14, 4), nullable=False)
        unit = Column(String(16), nullable=False)
        estimated_cost_paise = Column(Integer, default=0, nullable=False)
        reason = Column(String(32), default="SPOILED", nullable=False)
        reported_by = Column(String(128), nullable=True)
        status = Column(String(32), default="APPROVED", nullable=False) # RECORDED, APPROVED
        notes = Column(Text, nullable=True)

    class StockCount(Base, TenantScopedMixin):
        """Physical inventory stock count session."""
        __tablename__ = "stock_counts"

        branch_id = Column(String(64), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True, index=True)
        session_number = Column(String(64), nullable=False, index=True)
        status = Column(String(32), default="IN_PROGRESS", nullable=False) # IN_PROGRESS, SUBMITTED, APPROVED
        started_at = Column(String(64), nullable=False)
        completed_at = Column(String(64), nullable=True)
        counted_by = Column(String(128), nullable=True)
        variance_total_paise = Column(Integer, default=0, nullable=False)
        notes = Column(Text, nullable=True)

        items = relationship("StockCountItem", back_populates="stock_count", cascade="all, delete-orphan")

    class StockCountItem(Base, BaseModelMixin):
        """Line items for stock counts calculating Variance = Physical - Theoretical."""
        __tablename__ = "stock_count_items"

        session_id = Column(String(36), ForeignKey("stock_counts.id", ondelete="CASCADE"), nullable=False, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        theoretical_stock = Column(Numeric(14, 4), nullable=False)
        physical_stock = Column(Numeric(14, 4), nullable=False)
        variance_quantity = Column(Numeric(14, 4), nullable=False) # physical - theoretical
        variance_cost_paise = Column(Integer, default=0, nullable=False)
        unit = Column(String(16), nullable=False)

        stock_count = relationship("StockCount", back_populates="items")

    class StockTransfer(Base, TenantScopedMixin):
        """Inter-branch or central-kitchen-to-outlet stock transfer manifest."""
        __tablename__ = "stock_transfers"

        from_branch_id = Column(String(64), ForeignKey("branches.id", ondelete="RESTRICT"), nullable=False, index=True)
        to_branch_id = Column(String(64), ForeignKey("branches.id", ondelete="RESTRICT"), nullable=False, index=True)
        transfer_number = Column(String(64), nullable=False, index=True)
        status = Column(String(32), default="REQUESTED", nullable=False) # REQUESTED, APPROVED, DISPATCHED, RECEIVED, REJECTED
        request_date = Column(String(64), nullable=False)
        dispatch_date = Column(String(64), nullable=True)
        receive_date = Column(String(64), nullable=True)
        requested_by = Column(String(128), nullable=True)
        dispatched_by = Column(String(128), nullable=True)
        received_by = Column(String(128), nullable=True)
        notes = Column(Text, nullable=True)

        items = relationship("StockTransferItem", back_populates="stock_transfer", cascade="all, delete-orphan")

    class StockTransferItem(Base, BaseModelMixin):
        """Line items for stock transfers."""
        __tablename__ = "stock_transfer_items"

        transfer_id = Column(String(36), ForeignKey("stock_transfers.id", ondelete="CASCADE"), nullable=False, index=True)
        material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="RESTRICT"), nullable=False, index=True)
        material_name = Column(String(128), nullable=False)
        requested_quantity = Column(Numeric(14, 4), nullable=False)
        dispatched_quantity = Column(Numeric(14, 4), default=0.0, nullable=False)
        received_quantity = Column(Numeric(14, 4), default=0.0, nullable=False)
        damaged_quantity = Column(Numeric(14, 4), default=0.0, nullable=False)
        unit = Column(String(16), nullable=False)

        stock_transfer = relationship("StockTransfer", back_populates="items")

except ImportError:
    class InventoryUnit:  # type: ignore
        pass
    class UnitConversion:  # type: ignore
        pass
    class InventoryCategory:  # type: ignore
        pass
    class RawMaterial:  # type: ignore
        pass
    class Supplier:  # type: ignore
        pass
    class SupplierItem:  # type: ignore
        pass
    class StockBalance:  # type: ignore
        pass
    class PurchaseOrder:  # type: ignore
        pass
    class PurchaseOrderItem:  # type: ignore
        pass
    class GoodsReceipt:  # type: ignore
        pass
    class GoodsReceiptItem:  # type: ignore
        pass
    class Recipe:  # type: ignore
        pass
    class RecipeIngredient:  # type: ignore
        pass
    class StockMovement:  # type: ignore
        pass
    class WastageEntry:  # type: ignore
        pass
    class StockCount:  # type: ignore
        pass
    class StockCountItem:  # type: ignore
        pass
    class StockTransfer:  # type: ignore
        pass
    class StockTransferItem:  # type: ignore
        pass

