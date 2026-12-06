"""
Pydantic v2 and Dataclass schemas for VSW Inventory 360 (Phase 1).
Supports Units, Conversions, Categories, Raw Materials, Suppliers, and Balances.
Provides full backward compatibility with legacy InventoryItemCreate/Response.
"""

from typing import Optional, List, Dict, Any
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field, ConfigDict

    class UnitBase(BaseModel):
        code: str = Field(..., max_length=16, description="Unit code (e.g. kg, g, ltr, ml, pcs)")
        name: str = Field(..., max_length=64, description="Full unit name (e.g. Kilogram)")
        dimension: str = Field(..., max_length=16, description="Dimension: MASS, VOLUME, or COUNT")
        symbol: str = Field(..., max_length=8, description="Display symbol (e.g. kg, L)")
        is_base_unit: bool = Field(False, description="Whether this is the base dimensional unit")

    class UnitCreate(UnitBase):
        pass

    class UnitResponse(UnitBase):
        id: str
        model_config = ConfigDict(from_attributes=True)

    class UnitConversionCreate(BaseModel):
        from_unit: str = Field(..., max_length=16)
        to_unit: str = Field(..., max_length=16)
        multiplier: float = Field(..., gt=0, description="to_qty = from_qty * multiplier")

    class UnitConversionResponse(UnitConversionCreate):
        id: str
        model_config = ConfigDict(from_attributes=True)

    class ConvertQuantityRequest(BaseModel):
        quantity: float = Field(..., description="Quantity to convert")
        from_unit: str = Field(..., description="Source unit code")
        to_unit: str = Field(..., description="Target unit code")

    class ConvertQuantityResponse(BaseModel):
        from_quantity: float
        from_unit: str
        to_quantity: float
        to_unit: str
        multiplier: float

    # Category Schemas
    class InventoryCategoryBase(BaseModel):
        name: str = Field(..., min_length=2, max_length=128)
        description: Optional[str] = Field(None, max_length=256)
        sort_order: int = Field(0)
        is_active: bool = Field(True)

    class InventoryCategoryCreate(InventoryCategoryBase):
        restaurant_id: str = Field("rest_demo_annapurna")

    class InventoryCategoryUpdate(BaseModel):
        name: Optional[str] = None
        description: Optional[str] = None
        sort_order: Optional[int] = None
        is_active: Optional[bool] = None

    class InventoryCategoryResponse(InventoryCategoryBase):
        id: str
        restaurant_id: str
        created_at: str
        model_config = ConfigDict(from_attributes=True)

    # Raw Material Schemas
    class RawMaterialBase(BaseModel):
        name: str = Field(..., min_length=2, max_length=128)
        sku: str = Field(..., min_length=2, max_length=64)
        category_id: Optional[str] = None
        description: Optional[str] = None
        base_unit: str = Field("kg", description="Base accounting unit")
        purchase_unit: str = Field("kg", description="Unit supplier invoices in")
        consumption_unit: str = Field("g", description="Unit used in recipe BOM")
        opening_stock: float = Field(0.0, ge=0)
        min_stock: float = Field(5.0, ge=0, description="Low-stock threshold")
        reorder_level: float = Field(10.0, ge=0)
        max_stock: float = Field(100.0, ge=0)
        avg_purchase_cost_paise: int = Field(0, ge=0, description="Cost per base unit in integer paise")
        storage_location: str = Field("Main Kitchen Store")
        shelf_life_days: Optional[int] = None
        is_perishable: bool = Field(False)
        is_active: bool = Field(True)

    class RawMaterialCreate(RawMaterialBase):
        restaurant_id: str = Field("rest_demo_annapurna")
        supplier_id: Optional[str] = None
        supplier_name: Optional[str] = None

    class RawMaterialUpdate(BaseModel):
        name: Optional[str] = None
        category_id: Optional[str] = None
        description: Optional[str] = None
        base_unit: Optional[str] = None
        purchase_unit: Optional[str] = None
        consumption_unit: Optional[str] = None
        min_stock: Optional[float] = None
        reorder_level: Optional[float] = None
        max_stock: Optional[float] = None
        avg_purchase_cost_paise: Optional[int] = None
        storage_location: Optional[str] = None
        shelf_life_days: Optional[int] = None
        is_perishable: Optional[bool] = None
        is_active: Optional[bool] = None

    class RawMaterialResponse(RawMaterialBase):
        id: str
        restaurant_id: str
        current_stock: float = 0.0
        available_stock: float = 0.0
        valuation_paise: int = 0
        is_low_stock: bool = False
        is_out_of_stock: bool = False
        category_name: Optional[str] = None
        supplier_name: Optional[str] = None
        created_at: str
        model_config = ConfigDict(from_attributes=True)

    # Supplier Schemas
    class SupplierBase(BaseModel):
        name: str = Field(..., min_length=2, max_length=128)
        contact_person: Optional[str] = None
        phone: str = Field(..., min_length=8, max_length=20)
        email: Optional[str] = None
        address: Optional[str] = None
        gstin: Optional[str] = None
        category: str = Field("General Provisions")
        payment_terms: str = Field("Net 15")
        credit_period_days: int = Field(15, ge=0)
        bank_details: Optional[str] = None
        is_active: bool = Field(True)

    class SupplierCreate(SupplierBase):
        restaurant_id: str = Field("rest_demo_annapurna")

    class SupplierUpdate(BaseModel):
        name: Optional[str] = None
        contact_person: Optional[str] = None
        phone: Optional[str] = None
        email: Optional[str] = None
        address: Optional[str] = None
        gstin: Optional[str] = None
        category: Optional[str] = None
        payment_terms: Optional[str] = None
        credit_period_days: Optional[int] = None
        is_active: Optional[bool] = None

    class SupplierResponse(SupplierBase):
        id: str
        restaurant_id: str
        created_at: str
        model_config = ConfigDict(from_attributes=True)

    class SupplierItemMapRequest(BaseModel):
        material_id: str
        supplier_part_code: Optional[str] = None
        unit_price_paise: int = Field(..., gt=0, description="Purchase price per purchase unit in integer paise")
        minimum_order_quantity: float = Field(1.0, gt=0)
        lead_time_days: int = Field(1, ge=0)
        is_preferred: bool = Field(False)

    class SupplierItemResponse(BaseModel):
        id: str
        supplier_id: str
        material_id: str
        supplier_part_code: Optional[str] = None
        unit_price_paise: int
        minimum_order_quantity: float
        lead_time_days: int
        is_preferred: bool
        material_name: Optional[str] = None
        supplier_name: Optional[str] = None
        model_config = ConfigDict(from_attributes=True)

    # Stock Adjustment Voucher
    class StockAdjustmentVoucherRequest(BaseModel):
        material_id: str
        branch_id: Optional[str] = None
        adjustment_type: str = Field(..., description="STOCK_IN, STOCK_OUT, WASTAGE, AUDIT")
        quantity: float = Field(..., gt=0)
        unit: Optional[str] = None
        reason: Optional[str] = None
        notes: Optional[str] = None
        cost_price_paise: Optional[int] = None

    class StockAdjustmentVoucherResponse(BaseModel):
        id: str
        material_id: str
        material_name: str
        adjustment_type: str
        quantity: float
        unit: str
        stock_before: float
        stock_after: float
        reason: Optional[str] = None
        created_at: str

except ImportError:
    # Dataclass fallbacks for environments without pydantic v2
    @dataclasses.dataclass
    class UnitBase:  # type: ignore
        code: str
        name: str
        dimension: str
        symbol: str
        is_base_unit: bool = False

    @dataclasses.dataclass
    class UnitCreate(UnitBase):  # type: ignore
        pass

    @dataclasses.dataclass
    class UnitResponse(UnitBase):  # type: ignore
        id: str = ""

    @dataclasses.dataclass
    class UnitConversionCreate:  # type: ignore
        from_unit: str
        to_unit: str
        multiplier: float

    @dataclasses.dataclass
    class UnitConversionResponse(UnitConversionCreate):  # type: ignore
        id: str = ""

    @dataclasses.dataclass
    class ConvertQuantityRequest:  # type: ignore
        quantity: float
        from_unit: str
        to_unit: str

    @dataclasses.dataclass
    class ConvertQuantityResponse:  # type: ignore
        from_quantity: float
        from_unit: str
        to_quantity: float
        to_unit: str
        multiplier: float

    @dataclasses.dataclass
    class InventoryCategoryCreate:  # type: ignore
        name: str
        restaurant_id: str = "rest_demo_annapurna"
        description: Optional[str] = None
        sort_order: int = 0
        is_active: bool = True

    @dataclasses.dataclass
    class InventoryCategoryResponse:  # type: ignore
        id: str
        name: str
        restaurant_id: str
        description: Optional[str] = None
        sort_order: int = 0
    @dataclasses.dataclass
    class InventoryCategoryUpdate:  # type: ignore
        name: Optional[str] = None
        description: Optional[str] = None
        sort_order: Optional[int] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class RawMaterialUpdate:  # type: ignore
        name: Optional[str] = None
        category_id: Optional[str] = None
        description: Optional[str] = None
        base_unit: Optional[str] = None
        purchase_unit: Optional[str] = None
        consumption_unit: Optional[str] = None
        min_stock: Optional[float] = None
        reorder_level: Optional[float] = None
        max_stock: Optional[float] = None
        avg_purchase_cost_paise: Optional[int] = None
        storage_location: Optional[str] = None
        shelf_life_days: Optional[int] = None
        is_perishable: Optional[bool] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class SupplierUpdate:  # type: ignore
        name: Optional[str] = None
        contact_person: Optional[str] = None
        phone: Optional[str] = None
        email: Optional[str] = None
        address: Optional[str] = None
        gstin: Optional[str] = None
        category: Optional[str] = None
        payment_terms: Optional[str] = None
        credit_period_days: Optional[int] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class SupplierItemMapRequest:  # type: ignore
        material_id: str
        unit_price_paise: int
        supplier_part_code: Optional[str] = None
        minimum_order_quantity: float = 1.0
        lead_time_days: int = 1
        is_preferred: bool = False

    @dataclasses.dataclass
    class SupplierItemResponse:  # type: ignore
        id: str
        supplier_id: str
        material_id: str
        unit_price_paise: int
        minimum_order_quantity: float
        lead_time_days: int
        is_preferred: bool
        supplier_part_code: Optional[str] = None
        material_name: Optional[str] = None
        supplier_name: Optional[str] = None

    @dataclasses.dataclass
    class RawMaterialCreate:  # type: ignore
        name: str
        sku: str
        restaurant_id: str = "rest_demo_annapurna"
        category_id: Optional[str] = None
        description: Optional[str] = None
        base_unit: str = "kg"
        purchase_unit: str = "kg"
        consumption_unit: str = "g"
        opening_stock: float = 0.0
        min_stock: float = 5.0
        reorder_level: float = 10.0
        max_stock: float = 100.0
        avg_purchase_cost_paise: int = 0
        storage_location: str = "Main Kitchen Store"
        shelf_life_days: Optional[int] = None
        is_perishable: bool = False
        is_active: bool = True
        supplier_id: Optional[str] = None
        supplier_name: Optional[str] = None

    @dataclasses.dataclass
    class RawMaterialResponse:  # type: ignore
        id: str
        name: str
        sku: str
        restaurant_id: str
        base_unit: str
        purchase_unit: str
        consumption_unit: str
        opening_stock: float
        min_stock: float
        reorder_level: float
        max_stock: float
        avg_purchase_cost_paise: int
        storage_location: str
        is_perishable: bool
        is_active: bool
        current_stock: float = 0.0
        available_stock: float = 0.0
        valuation_paise: int = 0
        is_low_stock: bool = False
        is_out_of_stock: bool = False
        category_id: Optional[str] = None
        category_name: Optional[str] = None
        supplier_name: Optional[str] = None
        created_at: str = ""

    @dataclasses.dataclass
    class SupplierCreate:  # type: ignore
        name: str
        phone: str
        restaurant_id: str = "rest_demo_annapurna"
        contact_person: Optional[str] = None
        email: Optional[str] = None
        address: Optional[str] = None
        gstin: Optional[str] = None
        category: str = "General Provisions"
        payment_terms: str = "Net 15"
        credit_period_days: int = 15
        is_active: bool = True

    @dataclasses.dataclass
    class SupplierResponse:  # type: ignore
        id: str
        name: str
        phone: str
        restaurant_id: str
        contact_person: Optional[str] = None
        email: Optional[str] = None
        address: Optional[str] = None
        gstin: Optional[str] = None
        category: str = "General Provisions"
        payment_terms: str = "Net 15"
        credit_period_days: int = 15
        is_active: bool = True
        created_at: str = ""

    @dataclasses.dataclass
    class StockAdjustmentVoucherRequest:  # type: ignore
        material_id: str
        adjustment_type: str
        quantity: float
        branch_id: Optional[str] = None
        unit: Optional[str] = None
        reason: Optional[str] = None
        notes: Optional[str] = None
        cost_price_paise: Optional[int] = None

    @dataclasses.dataclass
    class StockAdjustmentVoucherResponse:  # type: ignore
        id: str
        material_id: str
        material_name: str
        adjustment_type: str
        quantity: float
        unit: str
        stock_before: float
        stock_after: float
        reason: Optional[str] = None
        created_at: str = ""
