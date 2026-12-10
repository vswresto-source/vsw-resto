import React, { useState, useEffect, useMemo } from 'react';
import {
  Boxes,
  Package,
  Layers,
  Scale,
  Truck,
  AlertTriangle,
  TrendingUp,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  ArrowUpDown,
  Warehouse,
  ChevronDown,
  ChevronRight,
  Edit2,
  Trash2,
  X,
  Calculator,
  ShieldAlert,
  Save,
  RotateCcw,
  FolderPlus,
  Check,
  Receipt,
  ClipboardCheck,
  Download,
  Eye,
  ChefHat,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../../firebase';
import { MenuItem, Order, Restaurant } from '../../types';
import { formatPaise } from '../../lib/currency';
import {
  adjustInventoryStockBackend,
  fetchInventoryCategoriesBackend,
  fetchInventoryItemsBackend,
} from '../../lib/api';
import { InventoryKotRecipesPanel } from './InventoryKotRecipesPanel';

interface RawMaterialItem {
  id: string;
  restaurant_id?: string;
  name: string;
  sku: string;
  category_id: string;
  category_name?: string;
  base_unit: string;
  purchase_unit: string;
  consumption_unit: string;
  current_stock: number;
  available_stock: number;
  min_stock: number;
  reorder_level: number;
  max_stock: number;
  avg_purchase_cost_paise: number;
  valuation_paise: number;
  storage_location: string;
  supplier_name?: string;
  is_low_stock: boolean;
  is_out_of_stock: boolean;
  is_perishable: boolean;
  updated_at?: string;
}

interface InventoryCategoryItem {
  id: string;
  restaurant_id?: string;
  name: string;
  description?: string;
  default_storage?: string;
  sort_order: number;
  item_count?: number;
  updated_at?: string;
}

interface SupplierItem {
  id: string;
  name: string;
  contact_person?: string;
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  category: string;
  payment_terms: string;
  credit_period_days: number;
  contracted_count?: number;
}

interface StockMovementItem {
  id: string;
  restaurant_id?: string;
  item_id: string;
  item_name: string;
  adjustment_type: 'STOCK_IN' | 'STOCK_OUT' | 'WASTAGE' | 'AUDIT';
  quantity: number;
  unit: string;
  stock_before: number;
  stock_after: number;
  reason?: string;
  created_at: string;
}

interface CategoryBatchState {
  action: 'add_stock' | 'deduct_stock' | 'set_stock' | 'cost_pct' | 'move_category' | 'set_storage';
  value: string;
  targetCategoryId: string;
  targetStorage: string;
  reason: string;
}

interface BillChecklistLineItem {
  id: string;
  source: 'inbuilt' | 'manual';
  material_id?: string;
  name: string;
  sku?: string;
  category_name?: string;
  unit: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
}

interface ManualBillRowDraft {
  id: string;
  checked: boolean;
  name: string;
  unit: string;
  qtyStr: string;
  priceRupeesStr: string;
}

interface InventoryBillRecord {
  id: string;
  restaurant_id?: string;
  bill_number: string;
  bill_date: string;
  supplier_name: string;
  entry_mode: 'automatic' | 'manual' | 'mixed';
  total_items: number;
  total_quantity: number;
  subtotal_paise: number;
  extra_charges_paise: number;
  discount_paise: number;
  grand_total_paise: number;
  paper_bill_total_paise: number;
  tally_diff_paise: number;
  tally_status: 'matched' | 'mismatch' | 'unchecked';
  payment_status: 'paid' | 'unpaid';
  stock_updated: boolean;
  notes?: string;
  items: BillChecklistLineItem[];
  created_at: string;
  updated_at?: string;
}

interface Inventory360ManagerProps {
  restaurant: Restaurant;
  menuItems?: MenuItem[];
  orders?: Order[];
  onMenuItemsSynced?: () => void;
}

const STORAGE_ZONES = [
  'Main Kitchen Store',
  'Walk-in Chiller',
  'Dry Grain Store',
  'Spice Rack',
  'Produce Cold Room',
  'Oil Store',
  'Packaging Bay',
];

const INITIAL_CATEGORIES: InventoryCategoryItem[] = [
  {
    id: 'cat_dairy',
    name: 'Dairy & Cheese',
    description: 'Fresh milk, paneer, butter, cream, yogurt',
    default_storage: 'Walk-in Chiller',
    sort_order: 1,
    item_count: 2,
  },
  {
    id: 'cat_grains',
    name: 'Grains & Pulses',
    description: 'Basmati rice, dals, pulses, flours',
    default_storage: 'Dry Grain Store',
    sort_order: 2,
    item_count: 3,
  },
  {
    id: 'cat_oils',
    name: 'Oils & Ghee',
    description: 'Cooking oils, desi ghee, mustard oil',
    default_storage: 'Oil Store',
    sort_order: 3,
    item_count: 1,
  },
  {
    id: 'cat_spices',
    name: 'Spices & Masalas',
    description: 'Whole spices, garam masala, chili powder',
    default_storage: 'Spice Rack',
    sort_order: 4,
    item_count: 1,
  },
  {
    id: 'cat_produce',
    name: 'Fresh Produce',
    description: 'Tomatoes, onions, potatoes, ginger, coriander',
    default_storage: 'Produce Cold Room',
    sort_order: 5,
    item_count: 1,
  },
  {
    id: 'cat_packaging',
    name: 'Packaging & Disposables',
    description: 'Takeaway boxes, containers, paper bags',
    default_storage: 'Packaging Bay',
    sort_order: 6,
    item_count: 0,
  },
];

const INITIAL_MATERIALS: RawMaterialItem[] = [
  {
    id: 'inv_paneer',
    name: 'Fresh Malai Paneer',
    sku: 'RAW-PAN-01',
    category_id: 'cat_dairy',
    category_name: 'Dairy & Cheese',
    base_unit: 'kg',
    purchase_unit: 'kg',
    consumption_unit: 'g',
    current_stock: 18.5,
    available_stock: 18.5,
    min_stock: 5.0,
    reorder_level: 10.0,
    max_stock: 40.0,
    avg_purchase_cost_paise: 32000,
    valuation_paise: 592000,
    storage_location: 'Walk-in Chiller',
    supplier_name: 'Amul Dairy Wholesaler',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: true,
  },
  {
    id: 'inv_rice',
    name: 'Aged Basmati Rice (Daawat)',
    sku: 'RAW-RIC-01',
    category_id: 'cat_grains',
    category_name: 'Grains & Pulses',
    base_unit: 'kg',
    purchase_unit: 'bag',
    consumption_unit: 'g',
    current_stock: 45.0,
    available_stock: 45.0,
    min_stock: 15.0,
    reorder_level: 25.0,
    max_stock: 150.0,
    avg_purchase_cost_paise: 11000,
    valuation_paise: 495000,
    storage_location: 'Dry Grain Store',
    supplier_name: 'Punjab Agro Supply',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: false,
  },
  {
    id: 'inv_butter',
    name: 'Yellow Table Butter',
    sku: 'RAW-BUT-01',
    category_id: 'cat_dairy',
    category_name: 'Dairy & Cheese',
    base_unit: 'kg',
    purchase_unit: 'box',
    consumption_unit: 'g',
    current_stock: 12.0,
    available_stock: 12.0,
    min_stock: 4.0,
    reorder_level: 8.0,
    max_stock: 30.0,
    avg_purchase_cost_paise: 46000,
    valuation_paise: 552000,
    storage_location: 'Walk-in Chiller',
    supplier_name: 'Nandini Milk Union',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: true,
  },
  {
    id: 'inv_maida',
    name: 'Refined Wheat Flour (Maida)',
    sku: 'RAW-FLR-01',
    category_id: 'cat_grains',
    category_name: 'Grains & Pulses',
    base_unit: 'kg',
    purchase_unit: 'bag',
    consumption_unit: 'g',
    current_stock: 30.0,
    available_stock: 30.0,
    min_stock: 10.0,
    reorder_level: 20.0,
    max_stock: 100.0,
    avg_purchase_cost_paise: 3800,
    valuation_paise: 114000,
    storage_location: 'Dry Grain Store',
    supplier_name: 'Bangalore Flour Mills',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: false,
  },
  {
    id: 'inv_dal',
    name: 'Black Urad Whole (Makhani)',
    sku: 'RAW-DAL-01',
    category_id: 'cat_grains',
    category_name: 'Grains & Pulses',
    base_unit: 'kg',
    purchase_unit: 'kg',
    consumption_unit: 'g',
    current_stock: 3.2,
    available_stock: 3.2,
    min_stock: 8.0,
    reorder_level: 12.0,
    max_stock: 50.0,
    avg_purchase_cost_paise: 14000,
    valuation_paise: 44800,
    storage_location: 'Dry Grain Store',
    supplier_name: 'Organic Pulses Hub',
    is_low_stock: true,
    is_out_of_stock: false,
    is_perishable: false,
  },
  {
    id: 'inv_oil',
    name: 'Cold Pressed Mustard & Refined Oil',
    sku: 'RAW-OIL-01',
    category_id: 'cat_oils',
    category_name: 'Oils & Ghee',
    base_unit: 'ltr',
    purchase_unit: 'tin',
    consumption_unit: 'ml',
    current_stock: 22.0,
    available_stock: 22.0,
    min_stock: 10.0,
    reorder_level: 15.0,
    max_stock: 60.0,
    avg_purchase_cost_paise: 13500,
    valuation_paise: 297000,
    storage_location: 'Oil Store',
    supplier_name: 'Fortune Oils Agency',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: false,
  },
  {
    id: 'inv_tomato',
    name: 'Fresh Hybrid Tomatoes',
    sku: 'RAW-TOM-01',
    category_id: 'cat_produce',
    category_name: 'Fresh Produce',
    base_unit: 'kg',
    purchase_unit: 'crate',
    consumption_unit: 'g',
    current_stock: 14.0,
    available_stock: 14.0,
    min_stock: 6.0,
    reorder_level: 12.0,
    max_stock: 35.0,
    avg_purchase_cost_paise: 2800,
    valuation_paise: 39200,
    storage_location: 'Produce Cold Room',
    supplier_name: 'APMC Fresh Greens',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: true,
  },
  {
    id: 'inv_garam_masala',
    name: 'Royal Garam Masala Blend',
    sku: 'RAW-SP-01',
    category_id: 'cat_spices',
    category_name: 'Spices & Masalas',
    base_unit: 'kg',
    purchase_unit: 'pkt',
    consumption_unit: 'g',
    current_stock: 4.5,
    available_stock: 4.5,
    min_stock: 1.5,
    reorder_level: 3.0,
    max_stock: 10.0,
    avg_purchase_cost_paise: 85000,
    valuation_paise: 382500,
    storage_location: 'Spice Rack',
    supplier_name: 'Everest Spices',
    is_low_stock: false,
    is_out_of_stock: false,
    is_perishable: false,
  },
];

const INITIAL_SUPPLIERS: SupplierItem[] = [
  {
    id: 'sup_amul',
    name: 'Amul Dairy Wholesaler',
    contact_person: 'Mr. Ramesh Joshi',
    phone: '+91 98450 11223',
    email: 'orders@amuldairy.in',
    gstin: '29AAAAA0000A1Z5',
    category: 'Dairy & Cheese',
    payment_terms: 'Net 15',
    credit_period_days: 15,
    contracted_count: 4,
  },
  {
    id: 'sup_punjab_agro',
    name: 'Punjab Agro Supply',
    contact_person: 'Sardar Harpreet Singh',
    phone: '+91 98450 22334',
    email: 'sales@punjabagro.com',
    gstin: '29BBBBB1111B1Z6',
    category: 'Grains & Pulses',
    payment_terms: 'Net 30',
    credit_period_days: 30,
    contracted_count: 6,
  },
  {
    id: 'sup_fortune',
    name: 'Fortune Oils Agency',
    contact_person: 'Deepak Bansal',
    phone: '+91 98450 33445',
    email: 'supply@fortuneoils.in',
    gstin: '29CCCCC2222C1Z7',
    category: 'Oils & Ghee',
    payment_terms: 'Cash on Delivery',
    credit_period_days: 0,
    contracted_count: 2,
  },
  {
    id: 'sup_bangalore_flour',
    name: 'Bangalore Flour Mills',
    contact_person: 'K. Narayana Rao',
    phone: '+91 98450 44556',
    email: 'billing@blrflour.com',
    gstin: '29DDDDD3333D1Z8',
    category: 'Flour & Grains',
    payment_terms: 'Net 15',
    credit_period_days: 15,
    contracted_count: 3,
  },
];

const INITIAL_ADJUSTMENTS: StockMovementItem[] = [
  {
    id: 'adj_1',
    item_id: 'inv_paneer',
    item_name: 'Fresh Malai Paneer',
    adjustment_type: 'STOCK_IN',
    quantity: 10.0,
    unit: 'kg',
    stock_before: 8.5,
    stock_after: 18.5,
    reason: 'Morning delivery from Amul Dairy',
    created_at: new Date(Date.now() - 3600000 * 4).toISOString(),
  },
  {
    id: 'adj_2',
    item_id: 'inv_tomato',
    item_name: 'Fresh Hybrid Tomatoes',
    adjustment_type: 'WASTAGE',
    quantity: 1.5,
    unit: 'kg',
    stock_before: 15.5,
    stock_after: 14.0,
    reason: 'Sorting loss (bruised tomatoes)',
    created_at: new Date(Date.now() - 3600000 * 7).toISOString(),
  },
  {
    id: 'adj_3',
    item_id: 'inv_dal',
    item_name: 'Black Urad Whole (Makhani)',
    adjustment_type: 'STOCK_OUT',
    quantity: 4.0,
    unit: 'kg',
    stock_before: 7.2,
    stock_after: 3.2,
    reason: 'Bulk Daal Makhani batch prep for dinner',
    created_at: new Date(Date.now() - 3600000 * 12).toISOString(),
  },
];

const INITIAL_BILLS: InventoryBillRecord[] = [
  {
    id: 'bill_101',
    bill_number: 'BILL-2026-101',
    bill_date: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
    supplier_name: 'Amul Dairy Wholesaler',
    entry_mode: 'automatic',
    total_items: 2,
    total_quantity: 15,
    subtotal_paise: 550000,
    extra_charges_paise: 0,
    discount_paise: 0,
    grand_total_paise: 550000,
    paper_bill_total_paise: 550000,
    tally_diff_paise: 0,
    tally_status: 'matched',
    payment_status: 'paid',
    stock_updated: true,
    notes: 'Morning dairy crate bill verified',
    items: [
      {
        id: 'line_1',
        source: 'inbuilt',
        material_id: 'inv_paneer',
        name: 'Fresh Malai Paneer',
        sku: 'RAW-PAN-01',
        category_name: 'Dairy & Cheese',
        unit: 'kg',
        quantity: 10,
        unit_price_paise: 32000,
        line_total_paise: 320000,
      },
      {
        id: 'line_2',
        source: 'inbuilt',
        material_id: 'inv_butter',
        name: 'Yellow Table Butter',
        sku: 'RAW-BUT-01',
        category_name: 'Dairy & Cheese',
        unit: 'kg',
        quantity: 5,
        unit_price_paise: 46000,
        line_total_paise: 230000,
      },
    ],
    created_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'bill_102',
    bill_number: 'BILL-2026-102',
    bill_date: new Date().toISOString().slice(0, 10),
    supplier_name: 'Punjab Agro Supply',
    entry_mode: 'mixed',
    total_items: 2,
    total_quantity: 26,
    subtotal_paise: 295000,
    extra_charges_paise: 15000,
    discount_paise: 0,
    grand_total_paise: 310000,
    paper_bill_total_paise: 310000,
    tally_diff_paise: 0,
    tally_status: 'matched',
    payment_status: 'unpaid',
    stock_updated: true,
    notes: 'Includes ₹150 tempo unloading charge',
    items: [
      {
        id: 'line_3',
        source: 'inbuilt',
        material_id: 'inv_rice',
        name: 'Aged Basmati Rice (Daawat)',
        sku: 'RAW-RIC-01',
        category_name: 'Grains & Pulses',
        unit: 'kg',
        quantity: 25,
        unit_price_paise: 11000,
        line_total_paise: 275000,
      },
      {
        id: 'line_4',
        source: 'manual',
        name: 'Jute Gunny Bags (Extra)',
        unit: 'pcs',
        quantity: 1,
        unit_price_paise: 20000,
        line_total_paise: 20000,
      },
    ],
    created_at: new Date(Date.now() - 3600000 * 5).toISOString(),
  },
];

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function roundQty(val: number): number {
  return Math.round(val * 100) / 100;
}

export const Inventory360Manager: React.FC<Inventory360ManagerProps> = ({
  restaurant,
  menuItems = [],
  orders = [],
  onMenuItemsSynced,
}) => {
  const restaurantId = restaurant.id;

  // Navigation & view mode
  const [activeSubTab, setActiveSubTab] = useState<
    'materials' | 'recipes_kot' | 'bills' | 'categories' | 'units' | 'suppliers' | 'adjustments'
  >('materials');
  const [materialsViewMode, setMaterialsViewMode] = useState<'by_category' | 'flat'>('by_category');

  // Stock calculator mode:
  // - 'delta': User enters how much to add (+5) or use (-2) -> calculates Old + Change = New
  // - 'set': User enters final counted stock (=20) -> calculates Diff = New - Old
  const [calcMode, setCalcMode] = useState<'delta' | 'set'>('delta');

  // Persisted collections
  const [materials, setMaterials] = useState<RawMaterialItem[]>(INITIAL_MATERIALS);
  const [categories, setCategories] = useState<InventoryCategoryItem[]>(INITIAL_CATEGORIES);
  const [suppliers] = useState<SupplierItem[]>(INITIAL_SUPPLIERS);
  const [adjustments, setAdjustments] = useState<StockMovementItem[]>(INITIAL_ADJUSTMENTS);
  const [bills, setBills] = useState<InventoryBillRecord[]>(INITIAL_BILLS);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'low_stock' | 'out_of_stock'>(
    'all'
  );

  // Draft input values keyed by item.id (stores delta string in 'delta' mode, or target stock string in 'set' mode)
  const [stockInputs, setStockInputs] = useState<Record<string, string>>({});
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [selectedByCat, setSelectedByCat] = useState<Record<string, string[]>>({});
  const [batchOpenForCat, setBatchOpenForCat] = useState<Record<string, boolean>>({});
  const [batchFormByCat, setBatchFormByCat] = useState<Record<string, CategoryBatchState>>({});
  const [recentlyUpdatedMap, setRecentlyUpdatedMap] = useState<
    Record<string, { before: number; after: number; unit: string }>
  >({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Modal: Single Stock Voucher (Receive / Waste)
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [selectedMaterialForAdjust, setSelectedMaterialForAdjust] =
    useState<RawMaterialItem | null>(null);
  const [adjustType, setAdjustType] = useState<'STOCK_IN' | 'STOCK_OUT' | 'WASTAGE' | 'AUDIT'>(
    'STOCK_IN'
  );
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustCostRupees, setAdjustCostRupees] = useState('');

  // Modal: Edit Material Master Details (Name, SKU, Category, Storage, Min Stock, Cost ₹)
  const [editingMaterial, setEditingMaterial] = useState<RawMaterialItem | null>(null);
  const [editMatName, setEditMatName] = useState('');
  const [editMatSku, setEditMatSku] = useState('');
  const [editMatCat, setEditMatCat] = useState('');
  const [editMatStorage, setEditMatStorage] = useState('Main Kitchen Store');
  const [editMatMinStock, setEditMatMinStock] = useState('2');
  const [editMatReorderLevel, setEditMatReorderLevel] = useState('5');
  const [editMatCostRupees, setEditMatCostRupees] = useState('100');

  // Modal: Add Raw Material
  const [isAddMaterialModalOpen, setIsAddMaterialModalOpen] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [newMatSku, setNewMatSku] = useState('');
  const [newMatCat, setNewMatCat] = useState('cat_dairy');
  const [newMatBaseUnit, setNewMatBaseUnit] = useState('kg');
  const [newMatPurUnit, setNewMatPurUnit] = useState('kg');
  const [newMatConsUnit, setNewMatConsUnit] = useState('g');
  const [newMatOpeningStock, setNewMatOpeningStock] = useState('5.0');
  const [newMatMinStock, setNewMatMinStock] = useState('2.0');
  const [newMatCostRupees, setNewMatCostRupees] = useState('150');
  const [newMatStorage, setNewMatStorage] = useState('Main Kitchen Store');

  // Modal: Add / Edit Category
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<InventoryCategoryItem | null>(null);
  const [catNameInput, setCatNameInput] = useState('');
  const [catDescInput, setCatDescInput] = useState('');
  const [catStorageInput, setCatStorageInput] = useState('Main Kitchen Store');

  // Unit Converter Tool State
  const [convQty, setConvQty] = useState('2.5');
  const [convFrom, setConvFrom] = useState('kg');
  const [convTo, setConvTo] = useState('g');
  const [convResult, setConvResult] = useState<string>('2500.0 g');
  const [convError, setConvError] = useState<string | null>(null);

  // Purchase Bill Checklist & Tally State
  const [billNumber, setBillNumber] = useState(`BILL-${new Date().getFullYear()}-103`);
  const [billDate, setBillDate] = useState(new Date().toISOString().slice(0, 10));
  const [billSupplier, setBillSupplier] = useState('Amul Dairy Wholesaler');
  const [billCustomSupplier, setBillCustomSupplier] = useState('');
  const [billEntryMode, setBillEntryMode] = useState<'automatic' | 'manual'>('automatic');
  const [billSearchQuery, setBillSearchQuery] = useState('');
  const [billCatFilter, setBillCatFilter] = useState('all');
  const [billShowOnlyChecked, setBillShowOnlyChecked] = useState(false);
  const [billInbuiltChecked, setBillInbuiltChecked] = useState<Record<string, boolean>>({});
  const [billInbuiltQty, setBillInbuiltQty] = useState<Record<string, string>>({});
  const [billInbuiltPrice, setBillInbuiltPrice] = useState<Record<string, string>>({});
  const [billManualRows, setBillManualRows] = useState<ManualBillRowDraft[]>([]);
  const [billExtraChargesRupees, setBillExtraChargesRupees] = useState('0');
  const [billDiscountRupees, setBillDiscountRupees] = useState('0');
  const [billPaperTotalRupees, setBillPaperTotalRupees] = useState('');
  const [billPaymentStatus, setBillPaymentStatus] = useState<'paid' | 'unpaid'>('paid');
  const [billAutoSyncStock, setBillAutoSyncStock] = useState(true);
  const [billNotes, setBillNotes] = useState('');
  const [viewingBill, setViewingBill] = useState<InventoryBillRecord | null>(null);

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  // Switch calculation mode cleanly (clears pending raw inputs so calculations never mismatch)
  const handleSwitchCalcMode = (nextMode: 'delta' | 'set') => {
    if (nextMode === calcMode) return;
    setStockInputs({});
    setCalcMode(nextMode);
  };

  // Hydrate from localStorage + Firestore sync
  useEffect(() => {
    const catKey = `vsw_inv_categories_${restaurantId}`;
    const matKey = `vsw_inv_materials_${restaurantId}`;
    const adjKey = `vsw_inv_adjustments_${restaurantId}`;
    const billKey = `vsw_inv_bills_${restaurantId}`;

    try {
      const savedCats = localStorage.getItem(catKey);
      if (savedCats) {
        const parsed = JSON.parse(savedCats);
        if (Array.isArray(parsed) && parsed.length > 0) setCategories(parsed);
      } else {
        setCategories(INITIAL_CATEGORIES);
      }

      const savedMats = localStorage.getItem(matKey);
      if (savedMats) {
        const parsed = JSON.parse(savedMats);
        if (Array.isArray(parsed)) setMaterials(parsed);
      } else {
        setMaterials(INITIAL_MATERIALS);
      }

      const savedAdjs = localStorage.getItem(adjKey);
      if (savedAdjs) {
        const parsed = JSON.parse(savedAdjs);
        if (Array.isArray(parsed)) setAdjustments(parsed);
      } else {
        setAdjustments(INITIAL_ADJUSTMENTS);
      }

      const savedBills = localStorage.getItem(billKey);
      if (savedBills) {
        const parsed = JSON.parse(savedBills);
        if (Array.isArray(parsed)) setBills(parsed);
      } else {
        setBills(INITIAL_BILLS);
      }
    } catch {
      // Fallback to initial demo sets on parse error
    }

    setStockInputs({});
    setSelectedByCat({});

    const syncFromBackend = async () => {
      try {
        const [backendCats, backendItems] = await Promise.all([
          fetchInventoryCategoriesBackend(restaurantId),
          fetchInventoryItemsBackend(restaurantId),
        ]);
        if (Array.isArray(backendCats) && backendCats.length > 0) {
          setCategories((prev) => {
            const existingMap = new Map(prev.map((c) => [c.id, c]));
            const merged = backendCats.map((bc, idx) => ({
              id: bc.id,
              restaurant_id: bc.restaurant_id,
              name: bc.name,
              description: bc.description || existingMap.get(bc.id)?.description || '',
              default_storage:
                existingMap.get(bc.id)?.default_storage || 'Main Kitchen Store',
              sort_order: existingMap.get(bc.id)?.sort_order ?? idx + 1,
            }));
            localStorage.setItem(catKey, JSON.stringify(merged));
            return merged;
          });
        }
        if (Array.isArray(backendItems) && backendItems.length > 0) {
          setMaterials((prev) => {
            const existingMap = new Map(prev.map((m) => [m.id, m]));
            const merged = backendItems.map((bi) => {
              const ex = existingMap.get(bi.id);
              const cur = Number(bi.current_stock ?? 0);
              const min = Number(bi.min_stock ?? ex?.min_stock ?? 0);
              const avg = Number(bi.avg_purchase_cost_paise ?? ex?.avg_purchase_cost_paise ?? 0);
              return {
                id: bi.id,
                restaurant_id: bi.restaurant_id,
                name: bi.name,
                sku: bi.sku,
                category_id: bi.category_id,
                category_name: ex?.category_name || 'Kitchen Stock',
                base_unit: bi.base_unit,
                purchase_unit: bi.purchase_unit || bi.base_unit,
                consumption_unit: bi.consumption_unit || bi.base_unit,
                current_stock: cur,
                available_stock: cur,
                min_stock: min,
                reorder_level: Number(bi.reorder_level ?? ex?.reorder_level ?? min * 2),
                max_stock: ex?.max_stock ?? Math.max(min * 5, 40),
                avg_purchase_cost_paise: avg,
                valuation_paise: Number(bi.total_stock_value_paise ?? Math.round(cur * avg)),
                storage_location: ex?.storage_location || 'Main Kitchen Store',
                supplier_name: ex?.supplier_name || 'Metro Cash & Carry',
                is_low_stock: Boolean(bi.is_low_stock),
                is_out_of_stock: Boolean(bi.is_out_of_stock),
                is_perishable: ex?.is_perishable ?? true,
              } as RawMaterialItem;
            });
            localStorage.setItem(matKey, JSON.stringify(merged));
            return merged;
          });
        }
      } catch {
        // Fallback to localStorage / Firestore when offline
      }
    };

    void syncFromBackend();

    if (!auth.currentUser) return;

    const unsubCats = onSnapshot(
      query(collection(db, 'inventoryCategories'), where('restaurantId', '==', restaurantId)),
      (snap) => {
        if (snap.empty) return;
        const rows = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              restaurant_id: data.restaurantId,
              name: data.name,
              description: data.description || '',
              default_storage: data.defaultStorage || 'Main Kitchen Store',
              sort_order: typeof data.sortOrder === 'number' ? data.sortOrder : 99,
              updated_at: data.updatedAt,
            } as InventoryCategoryItem;
          })
          .sort((a, b) => a.sort_order - b.sort_order);
        setCategories(rows);
        localStorage.setItem(catKey, JSON.stringify(rows));
      },
      (error) => {
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, 'inventoryCategories');
        }
      }
    );

    const unsubMats = onSnapshot(
      query(collection(db, 'inventoryMaterials'), where('restaurantId', '==', restaurantId)),
      (snap) => {
        if (snap.empty) return;
        const rows = snap.docs.map((d) => {
          const data = d.data();
          const currentStock = Number(data.currentStock ?? 0);
          const minStock = Number(data.minStock ?? 0);
          const avgPaise = Number(data.avgPurchaseCostPaise ?? 0);
          return {
            id: d.id,
            restaurant_id: data.restaurantId,
            name: data.name,
            sku: data.sku,
            category_id: data.categoryId,
            category_name: data.categoryName || 'General',
            base_unit: data.baseUnit || 'kg',
            purchase_unit: data.purchaseUnit || data.baseUnit || 'kg',
            consumption_unit: data.consumptionUnit || 'g',
            current_stock: currentStock,
            available_stock: currentStock,
            min_stock: minStock,
            reorder_level: Number(data.reorderLevel ?? minStock * 1.5),
            max_stock: Number(data.maxStock ?? Math.max(minStock * 5, 20)),
            avg_purchase_cost_paise: avgPaise,
            valuation_paise: Number(data.valuationPaise ?? Math.round(currentStock * avgPaise)),
            storage_location: data.storageLocation || 'Main Kitchen Store',
            supplier_name: data.supplierName || 'Metro Cash & Carry',
            is_low_stock: currentStock <= minStock,
            is_out_of_stock: currentStock <= 0,
            is_perishable: Boolean(data.isPerishable),
            updated_at: data.updatedAt,
          } as RawMaterialItem;
        });
        setMaterials(rows);
        localStorage.setItem(matKey, JSON.stringify(rows));
      },
      (error) => {
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, 'inventoryMaterials');
        }
      }
    );

    const unsubAdjs = onSnapshot(
      query(collection(db, 'inventoryAdjustments'), where('restaurantId', '==', restaurantId)),
      (snap) => {
        if (snap.empty) return;
        const rows = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              restaurant_id: data.restaurantId,
              item_id: data.itemId,
              item_name: data.itemName,
              adjustment_type: data.adjustmentType,
              quantity: Number(data.quantity ?? 0),
              unit: data.unit || 'kg',
              stock_before: Number(data.stockBefore ?? 0),
              stock_after: Number(data.stockAfter ?? 0),
              reason: data.reason || '',
              created_at: data.createdAt || new Date().toISOString(),
            } as StockMovementItem;
          })
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        setAdjustments(rows);
        localStorage.setItem(adjKey, JSON.stringify(rows));
      },
      (error) => {
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, 'inventoryAdjustments');
        }
      }
    );

    const unsubBills = onSnapshot(
      query(collection(db, 'inventoryBills'), where('restaurantId', '==', restaurantId)),
      (snap) => {
        if (snap.empty) return;
        const rows = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              restaurant_id: data.restaurantId,
              bill_number: data.billNumber,
              bill_date: data.billDate,
              supplier_name: data.supplierName || 'Local Vendor',
              entry_mode: data.entryMode || 'automatic',
              total_items: Number(data.totalItems ?? 0),
              total_quantity: Number(data.totalQuantity ?? 0),
              subtotal_paise: Number(data.subtotalPaise ?? 0),
              extra_charges_paise: Number(data.extraChargesPaise ?? 0),
              discount_paise: Number(data.discountPaise ?? 0),
              grand_total_paise: Number(data.grandTotalPaise ?? 0),
              paper_bill_total_paise: Number(data.paperBillTotalPaise ?? 0),
              tally_diff_paise: Number(data.tallyDiffPaise ?? 0),
              tally_status: data.tallyStatus || 'unchecked',
              payment_status: data.paymentStatus || 'paid',
              stock_updated: Boolean(data.stockUpdated),
              notes: data.notes || '',
              items: Array.isArray(data.items) ? data.items : [],
              created_at: data.createdAt || new Date().toISOString(),
              updated_at: data.updatedAt,
            } as InventoryBillRecord;
          })
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        setBills(rows);
        localStorage.setItem(billKey, JSON.stringify(rows));
      },
      (error) => {
        if ((error as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, 'inventoryBills');
        }
      }
    );

    return () => {
      unsubCats();
      unsubMats();
      unsubAdjs();
      unsubBills();
    };
  }, [restaurantId]);

  const persistCategoryToStore = async (cat: InventoryCategoryItem) => {
    if (!auth.currentUser) return;
    const docId = sanitizeDocId(`${restaurantId}_${cat.id}`);
    try {
      await setDoc(
        doc(db, 'inventoryCategories', docId),
        {
          restaurantId,
          name: cat.name.slice(0, 100),
          description: (cat.description || '').slice(0, 250),
          defaultStorage: (cat.default_storage || 'Main Kitchen Store').slice(0, 100),
          sortOrder: cat.sort_order,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (error) {
      if ((error as { code?: string })?.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, `inventoryCategories/${docId}`);
      }
    }
  };

  const persistMaterialToStore = async (mat: RawMaterialItem) => {
    if (!auth.currentUser) return;
    const docId = sanitizeDocId(`${restaurantId}_${mat.id}`);
    try {
      await setDoc(
        doc(db, 'inventoryMaterials', docId),
        {
          restaurantId,
          name: mat.name.slice(0, 120),
          sku: mat.sku.slice(0, 40),
          categoryId: mat.category_id.slice(0, 128),
          categoryName: (mat.category_name || 'General').slice(0, 100),
          baseUnit: mat.base_unit.slice(0, 20),
          purchaseUnit: mat.purchase_unit.slice(0, 20),
          consumptionUnit: mat.consumption_unit.slice(0, 20),
          currentStock: mat.current_stock,
          minStock: mat.min_stock,
          reorderLevel: mat.reorder_level,
          maxStock: mat.max_stock,
          avgPurchaseCostPaise: mat.avg_purchase_cost_paise,
          valuationPaise: mat.valuation_paise,
          storageLocation: mat.storage_location.slice(0, 100),
          supplierName: (mat.supplier_name || 'Metro Cash & Carry').slice(0, 120),
          isPerishable: mat.is_perishable,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (error) {
      if ((error as { code?: string })?.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, `inventoryMaterials/${docId}`);
      }
    }
  };

  const persistAdjustmentToStore = async (adj: StockMovementItem) => {
    if (!auth.currentUser) return;
    const docId = sanitizeDocId(`${restaurantId}_${adj.id}`);
    try {
      await setDoc(
        doc(db, 'inventoryAdjustments', docId),
        {
          restaurantId,
          itemId: adj.item_id.slice(0, 128),
          itemName: adj.item_name.slice(0, 120),
          adjustmentType: adj.adjustment_type,
          quantity: Math.max(0, adj.quantity),
          unit: adj.unit.slice(0, 20),
          stockBefore: adj.stock_before,
          stockAfter: adj.stock_after,
          reason: (adj.reason || '').slice(0, 300),
          createdAt: adj.created_at,
        },
        { merge: true }
      );
    } catch (error) {
      if ((error as { code?: string })?.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, `inventoryAdjustments/${docId}`);
      }
    }
  };

  const persistBillToStore = async (bill: InventoryBillRecord) => {
    if (!auth.currentUser) return;
    const docId = sanitizeDocId(`${restaurantId}_${bill.id}`);
    try {
      await setDoc(
        doc(db, 'inventoryBills', docId),
        {
          restaurantId,
          billNumber: bill.bill_number.slice(0, 60),
          billDate: bill.bill_date.slice(0, 40),
          supplierName: (bill.supplier_name || 'Local Vendor').slice(0, 120),
          entryMode: bill.entry_mode,
          totalItems: Math.max(1, bill.total_items),
          totalQuantity: Math.max(0, bill.total_quantity),
          subtotalPaise: Math.max(0, Math.round(bill.subtotal_paise)),
          extraChargesPaise: Math.max(0, Math.round(bill.extra_charges_paise)),
          discountPaise: Math.max(0, Math.round(bill.discount_paise)),
          grandTotalPaise: Math.max(0, Math.round(bill.grand_total_paise)),
          paperBillTotalPaise: Math.max(0, Math.round(bill.paper_bill_total_paise)),
          tallyDiffPaise: Math.round(bill.tally_diff_paise),
          tallyStatus: bill.tally_status,
          paymentStatus: bill.payment_status,
          stockUpdated: bill.stock_updated,
          notes: (bill.notes || '').slice(0, 400),
          items: bill.items.slice(0, 100),
          createdAt: bill.created_at,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (error) {
      if ((error as { code?: string })?.code === 'permission-denied') {
        handleFirestoreError(error, OperationType.WRITE, `inventoryBills/${docId}`);
      }
    }
  };

  const commitMaterials = (
    nextMaterials: RawMaterialItem[],
    changedItems: RawMaterialItem[],
    newMovements: StockMovementItem[] = []
  ) => {
    const prevById = new Map(materials.map((m) => [m.id, m]));
    const updatedHighlights: Record<string, { before: number; after: number; unit: string }> = {};
    changedItems.forEach((m) => {
      const prev = prevById.get(m.id);
      if (prev && prev.current_stock !== m.current_stock) {
        updatedHighlights[m.id] = {
          before: prev.current_stock,
          after: m.current_stock,
          unit: m.base_unit,
        };
      }
    });

    if (Object.keys(updatedHighlights).length > 0) {
      setRecentlyUpdatedMap((prev) => ({ ...prev, ...updatedHighlights }));
      const changedKeys = Object.keys(updatedHighlights);
      window.setTimeout(() => {
        setRecentlyUpdatedMap((curr) => {
          const next = { ...curr };
          changedKeys.forEach((k) => {
            if (next[k]?.after === updatedHighlights[k].after) {
              delete next[k];
            }
          });
          return next;
        });
      }, 4500);
    }

    setMaterials(nextMaterials);
    localStorage.setItem(`vsw_inv_materials_${restaurantId}`, JSON.stringify(nextMaterials));
    changedItems.forEach((m) => {
      void persistMaterialToStore(m);
    });

    if (newMovements.length > 0) {
      const nextAdjustments = [...newMovements, ...adjustments];
      setAdjustments(nextAdjustments);
      localStorage.setItem(`vsw_inv_adjustments_${restaurantId}`, JSON.stringify(nextAdjustments));
      newMovements.forEach((a) => {
        void persistAdjustmentToStore(a);
        if (a.quantity > 0) {
          void adjustInventoryStockBackend({
            item_id: a.item_id,
            adjustment_type: a.adjustment_type,
            quantity: a.quantity,
            reason: a.reason,
          })
            .then(() => {
              onMenuItemsSynced?.();
            })
            .catch(() => {});
        }
      });
    }
  };

  const commitCategories = (
    nextCategories: InventoryCategoryItem[],
    changedCat?: InventoryCategoryItem
  ) => {
    setCategories(nextCategories);
    localStorage.setItem(`vsw_inv_categories_${restaurantId}`, JSON.stringify(nextCategories));
    if (changedCat) {
      void persistCategoryToStore(changedCat);
    }
  };

  const commitBills = (nextBills: InventoryBillRecord[], changedBill?: InventoryBillRecord) => {
    setBills(nextBills);
    localStorage.setItem(`vsw_inv_bills_${restaurantId}`, JSON.stringify(nextBills));
    if (changedBill) {
      void persistBillToStore(changedBill);
    }
  };

  // Bill Checklist & Grand Total + Tally Live Calculator
  const billCalculation = useMemo(() => {
    const checkedLines: BillChecklistLineItem[] = [];
    const unitTotals: Record<string, number> = {};
    let inbuiltCount = 0;
    let manualCount = 0;

    if (billEntryMode === 'automatic') {
      materials.forEach((m) => {
        if (!billInbuiltChecked[m.id]) return;
        const qty = parseFloat(billInbuiltQty[m.id] || '0');
        const validQty = !isNaN(qty) && qty > 0 ? roundQty(qty) : 0;
        if (validQty <= 0) return;

        const priceStr = billInbuiltPrice[m.id];
        const parsedPrice =
          priceStr !== undefined && priceStr !== ''
            ? parseFloat(priceStr)
            : m.avg_purchase_cost_paise / 100;
        const unitPricePaise =
          !isNaN(parsedPrice) && parsedPrice >= 0
            ? Math.round(parsedPrice * 100)
            : m.avg_purchase_cost_paise;
        const lineTotalPaise = Math.round(validQty * unitPricePaise);

        checkedLines.push({
          id: `inb_${m.id}`,
          source: 'inbuilt',
          material_id: m.id,
          name: m.name,
          sku: m.sku,
          category_name: m.category_name || 'General',
          unit: m.base_unit,
          quantity: validQty,
          unit_price_paise: unitPricePaise,
          line_total_paise: lineTotalPaise,
        });

        unitTotals[m.base_unit] = roundQty((unitTotals[m.base_unit] || 0) + validQty);
        inbuiltCount += 1;
      });
    }

    billManualRows.forEach((row) => {
      if (!row.checked || !row.name.trim()) return;
      const qty = parseFloat(row.qtyStr || '0');
      const validQty = !isNaN(qty) && qty > 0 ? roundQty(qty) : 0;
      if (validQty <= 0) return;

      const parsedPrice = parseFloat(row.priceRupeesStr || '0');
      const unitPricePaise = !isNaN(parsedPrice) && parsedPrice >= 0 ? Math.round(parsedPrice * 100) : 0;
      const lineTotalPaise = Math.round(validQty * unitPricePaise);

      checkedLines.push({
        id: row.id,
        source: 'manual',
        name: row.name.trim(),
        unit: row.unit || 'pcs',
        quantity: validQty,
        unit_price_paise: unitPricePaise,
        line_total_paise: lineTotalPaise,
      });

      unitTotals[row.unit || 'pcs'] = roundQty((unitTotals[row.unit || 'pcs'] || 0) + validQty);
      manualCount += 1;
    });

    const totalItems = checkedLines.length;
    const totalQuantity = roundQty(checkedLines.reduce((acc, l) => acc + l.quantity, 0));
    const subtotalPaise = checkedLines.reduce((acc, l) => acc + l.line_total_paise, 0);

    const extraParsed = parseFloat(billExtraChargesRupees || '0');
    const extraChargesPaise = !isNaN(extraParsed) && extraParsed > 0 ? Math.round(extraParsed * 100) : 0;

    const discParsed = parseFloat(billDiscountRupees || '0');
    const discountPaise = !isNaN(discParsed) && discParsed > 0 ? Math.round(discParsed * 100) : 0;

    const grandTotalPaise = Math.max(0, subtotalPaise + extraChargesPaise - discountPaise);

    const hasPaperInput = billPaperTotalRupees.trim() !== '' && !isNaN(parseFloat(billPaperTotalRupees));
    const paperBillTotalPaise = hasPaperInput
      ? Math.max(0, Math.round(parseFloat(billPaperTotalRupees) * 100))
      : 0;
    const tallyDiffPaise = hasPaperInput ? grandTotalPaise - paperBillTotalPaise : 0;
    const tallyStatus: 'matched' | 'mismatch' | 'unchecked' = !hasPaperInput
      ? 'unchecked'
      : tallyDiffPaise === 0
      ? 'matched'
      : 'mismatch';

    const entryMode: 'automatic' | 'manual' | 'mixed' =
      inbuiltCount > 0 && manualCount > 0
        ? 'mixed'
        : manualCount > 0
        ? 'manual'
        : 'automatic';

    const unitSummary = Object.entries(unitTotals)
      .map(([u, q]) => `${q.toLocaleString('en-IN')} ${u}`)
      .join(' · ');

    return {
      checkedLines,
      totalItems,
      totalQuantity,
      unitSummary,
      subtotalPaise,
      extraChargesPaise,
      discountPaise,
      grandTotalPaise,
      hasPaperInput,
      paperBillTotalPaise,
      tallyDiffPaise,
      tallyStatus,
      entryMode,
      inbuiltCount,
      manualCount,
    };
  }, [
    materials,
    billEntryMode,
    billInbuiltChecked,
    billInbuiltQty,
    billInbuiltPrice,
    billManualRows,
    billExtraChargesRupees,
    billDiscountRupees,
    billPaperTotalRupees,
  ]);

  const filteredBillMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (billCatFilter !== 'all' && m.category_id !== billCatFilter) return false;
      if (billShowOnlyChecked && !billInbuiltChecked[m.id]) return false;
      if (billSearchQuery.trim()) {
        const q = billSearchQuery.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.sku.toLowerCase().includes(q) ||
          (m.category_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [materials, billCatFilter, billShowOnlyChecked, billInbuiltChecked, billSearchQuery]);

  const handleToggleBillInbuiltItem = (item: RawMaterialItem) => {
    const currentlyChecked = Boolean(billInbuiltChecked[item.id]);
    const nextChecked = !currentlyChecked;
    setBillInbuiltChecked((prev) => ({ ...prev, [item.id]: nextChecked }));
    if (nextChecked && (!billInbuiltQty[item.id] || parseFloat(billInbuiltQty[item.id]) <= 0)) {
      const suggestedQty = item.is_low_stock || item.is_out_of_stock
        ? Math.max(1, roundQty(Math.max(item.reorder_level, item.min_stock * 2) - item.current_stock))
        : 1;
      setBillInbuiltQty((prev) => ({ ...prev, [item.id]: String(suggestedQty) }));
    }
  };

  const handleBillInbuiltQtyChange = (item: RawMaterialItem, val: string) => {
    setBillInbuiltQty((prev) => ({ ...prev, [item.id]: val }));
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed > 0) {
      setBillInbuiltChecked((prev) => ({ ...prev, [item.id]: true }));
    } else if (val === '' || parsed === 0) {
      setBillInbuiltChecked((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleStepBillInbuiltQty = (item: RawMaterialItem, step: number) => {
    const curr = parseFloat(billInbuiltQty[item.id] || '0');
    const base = isNaN(curr) ? 0 : curr;
    const next = Math.max(0, roundQty(base + step));
    setBillInbuiltQty((prev) => ({ ...prev, [item.id]: next === 0 ? '' : String(next) }));
    setBillInbuiltChecked((prev) => ({ ...prev, [item.id]: next > 0 }));
  };

  const handleAddManualBillRow = () => {
    setBillManualRows((prev) => [
      ...prev,
      {
        id: `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        checked: true,
        name: '',
        unit: 'kg',
        qtyStr: '1',
        priceRupeesStr: '',
      },
    ]);
  };

  const handleUpdateManualBillRow = (id: string, patch: Partial<ManualBillRowDraft>) => {
    setBillManualRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleRemoveManualBillRow = (id: string) => {
    setBillManualRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleTickLowStockInBill = () => {
    const lowItems = materials.filter((m) => m.is_low_stock || m.is_out_of_stock);
    if (lowItems.length === 0) {
      showToast('All inbuilt inventory items are currently above minimum stock.');
      return;
    }
    const nextChecked = { ...billInbuiltChecked };
    const nextQty = { ...billInbuiltQty };
    lowItems.forEach((m) => {
      nextChecked[m.id] = true;
      if (!nextQty[m.id] || parseFloat(nextQty[m.id]) <= 0) {
        const needed = Math.max(1, roundQty(Math.max(m.reorder_level, m.min_stock * 2) - m.current_stock));
        nextQty[m.id] = String(needed);
      }
    });
    setBillEntryMode('automatic');
    setBillInbuiltChecked(nextChecked);
    setBillInbuiltQty(nextQty);
    showToast(`Ticked ${lowItems.length} low-stock item(s) into the bill checklist.`);
  };

  const handleClearBillDraft = () => {
    setBillInbuiltChecked({});
    setBillInbuiltQty({});
    setBillInbuiltPrice({});
    setBillManualRows(billEntryMode === 'manual' ? [
      { id: `man_${Date.now()}`, checked: true, name: '', unit: 'kg', qtyStr: '1', priceRupeesStr: '' }
    ] : []);
    setBillExtraChargesRupees('0');
    setBillDiscountRupees('0');
    setBillPaperTotalRupees('');
    setBillNotes('');
    setBillShowOnlyChecked(false);
  };

  const handleSaveBillChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (billCalculation.totalItems === 0) {
      showToast('Tick at least one inbuilt or manual item with a quantity above 0.');
      return;
    }

    const vendorName =
      billSupplier === '__custom__'
        ? billCustomSupplier.trim() || 'Custom Supplier'
        : billSupplier;
    const nowIso = new Date().toISOString();

    const newBill: InventoryBillRecord = {
      id: `bill_${Date.now()}`,
      bill_number: billNumber.trim() || `BILL-${Date.now().toString().slice(-4)}`,
      bill_date: billDate || nowIso.slice(0, 10),
      supplier_name: vendorName,
      entry_mode: billCalculation.entryMode,
      total_items: billCalculation.totalItems,
      total_quantity: billCalculation.totalQuantity,
      subtotal_paise: billCalculation.subtotalPaise,
      extra_charges_paise: billCalculation.extraChargesPaise,
      discount_paise: billCalculation.discountPaise,
      grand_total_paise: billCalculation.grandTotalPaise,
      paper_bill_total_paise: billCalculation.paperBillTotalPaise,
      tally_diff_paise: billCalculation.tallyDiffPaise,
      tally_status: billCalculation.tallyStatus,
      payment_status: billPaymentStatus,
      stock_updated: billAutoSyncStock && billCalculation.inbuiltCount > 0,
      notes: billNotes.trim(),
      items: billCalculation.checkedLines,
      created_at: nowIso,
      updated_at: nowIso,
    };

    // Sync checked inbuilt items into Inventory Stock & WAC Cost if enabled
    if (billAutoSyncStock && billCalculation.inbuiltCount > 0) {
      const lineByMatId = new Map<string, BillChecklistLineItem>();
      billCalculation.checkedLines.forEach((l) => {
        if (l.source === 'inbuilt' && l.material_id) {
          lineByMatId.set(l.material_id, l);
        }
      });

      const changedItems: RawMaterialItem[] = [];
      const newMovements: StockMovementItem[] = [];

      const nextMaterials = materials.map((m) => {
        const line = lineByMatId.get(m.id);
        if (!line) return m;

        const nextStock = roundQty(m.current_stock + line.quantity);
        let nextCostPaise = m.avg_purchase_cost_paise;
        if (line.unit_price_paise > 0 && nextStock > 0) {
          const oldVal = m.current_stock * m.avg_purchase_cost_paise;
          const addedVal = line.quantity * line.unit_price_paise;
          nextCostPaise = Math.round((oldVal + addedVal) / nextStock);
        }
        const nextValuationPaise = Math.round(nextStock * nextCostPaise);

        const updated: RawMaterialItem = {
          ...m,
          current_stock: nextStock,
          available_stock: nextStock,
          avg_purchase_cost_paise: nextCostPaise,
          valuation_paise: nextValuationPaise,
          is_low_stock: nextStock <= m.min_stock,
          is_out_of_stock: nextStock <= 0,
          updated_at: nowIso,
        };
        changedItems.push(updated);

        newMovements.push({
          id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          item_id: m.id,
          item_name: m.name,
          adjustment_type: 'STOCK_IN',
          quantity: line.quantity,
          unit: m.base_unit,
          stock_before: m.current_stock,
          stock_after: nextStock,
          reason: `Purchase Bill ${newBill.bill_number} (${vendorName})`,
          created_at: nowIso,
        });

        return updated;
      });

      if (changedItems.length > 0) {
        commitMaterials(nextMaterials, changedItems, newMovements);
      }
    }

    commitBills([newBill, ...bills], newBill);

    // Prepare next sequential bill number cleanly
    const nextIdx = bills.length + 104;
    setBillNumber(`BILL-${new Date().getFullYear()}-${nextIdx}`);
    handleClearBillDraft();
    showToast(
      newBill.stock_updated
        ? `Saved ${newBill.bill_number} (${formatPaise(newBill.grand_total_paise)}) & added stock to inventory.`
        : `Saved bill tally ${newBill.bill_number} (${formatPaise(newBill.grand_total_paise)}).`
    );
  };

  const handleToggleBillPayment = (bill: InventoryBillRecord) => {
    const nextStatus: 'paid' | 'unpaid' = bill.payment_status === 'paid' ? 'unpaid' : 'paid';
    const updated: InventoryBillRecord = {
      ...bill,
      payment_status: nextStatus,
      updated_at: new Date().toISOString(),
    };
    commitBills(
      bills.map((b) => (b.id === bill.id ? updated : b)),
      updated
    );
    if (viewingBill?.id === bill.id) setViewingBill(updated);
    showToast(`Marked ${bill.bill_number} as ${nextStatus.toUpperCase()}.`);
  };

  const handleDeleteBill = async (bill: InventoryBillRecord) => {
    commitBills(bills.filter((b) => b.id !== bill.id));
    if (viewingBill?.id === bill.id) setViewingBill(null);
    if (auth.currentUser) {
      const docId = sanitizeDocId(`${restaurantId}_${bill.id}`);
      try {
        await deleteDoc(doc(db, 'inventoryBills', docId));
      } catch {
        // Already removed locally
      }
    }
    showToast(`Removed bill ${bill.bill_number}.`);
  };

  const handleDownloadBillCsv = (bill: InventoryBillRecord) => {
    const rows = [
      ['Bill No', bill.bill_number],
      ['Date', bill.bill_date],
      ['Supplier', bill.supplier_name],
      ['Payment Status', bill.payment_status.toUpperCase()],
      ['Tally Status', bill.tally_status.toUpperCase()],
      [],
      ['Item Name', 'Source', 'Qty', 'Unit', 'Unit Price (INR)', 'Line Total (INR)'],
      ...bill.items.map((it) => [
        it.name,
        it.source,
        String(it.quantity),
        it.unit,
        (it.unit_price_paise / 100).toFixed(2),
        (it.line_total_paise / 100).toFixed(2),
      ]),
      [],
      ['Total Items', String(bill.total_items)],
      ['Total Quantity', String(bill.total_quantity)],
      ['Subtotal (INR)', (bill.subtotal_paise / 100).toFixed(2)],
      ['Extra Charges (INR)', (bill.extra_charges_paise / 100).toFixed(2)],
      ['Discount (INR)', (bill.discount_paise / 100).toFixed(2)],
      ['Grand Total (INR)', (bill.grand_total_paise / 100).toFixed(2)],
      ['Paper Bill Total (INR)', (bill.paper_bill_total_paise / 100).toFixed(2)],
      ['Tally Difference (INR)', (bill.tally_diff_paise / 100).toFixed(2)],
    ];

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${bill.bill_number}_tally.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Top Metrics Calculation
  const metrics = useMemo(() => {
    const totalMaterials = materials.length;
    const totalValuationPaise = materials.reduce((acc, m) => acc + m.valuation_paise, 0);
    const lowStockCount = materials.filter((m) => m.is_low_stock && !m.is_out_of_stock).length;
    const outOfStockCount = materials.filter((m) => m.is_out_of_stock).length;
    const totalCategories = categories.length;
    const totalSuppliers = suppliers.length;

    return {
      totalMaterials,
      totalValuationPaise,
      lowStockCount,
      outOfStockCount,
      totalCategories,
      totalSuppliers,
    };
  }, [materials, categories, suppliers]);

  // Unit conversion interactive logic
  useEffect(() => {
    const qty = parseFloat(convQty);
    if (isNaN(qty) || qty <= 0) {
      setConvResult('0');
      setConvError(null);
      return;
    }

    const massUnits = ['kg', 'g', 'mg'];
    const volUnits = ['ltr', 'ml'];

    const getDim = (u: string) => {
      if (massUnits.includes(u)) return 'MASS';
      if (volUnits.includes(u)) return 'VOLUME';
      return 'COUNT';
    };

    const d1 = getDim(convFrom);
    const d2 = getDim(convTo);

    if (d1 !== d2) {
      setConvError(
        `Incompatible dimensions: cannot convert ${d1} (${convFrom}) to ${d2} (${convTo})`
      );
      setConvResult('—');
      return;
    }

    setConvError(null);

    let baseVal = qty;
    if (convFrom === 'kg') baseVal = qty * 1000;
    else if (convFrom === 'mg') baseVal = qty * 0.001;
    else if (convFrom === 'ltr') baseVal = qty * 1000;
    else if (convFrom === 'box') baseVal = qty * 10;

    let targetVal = baseVal;
    if (convTo === 'kg') targetVal = baseVal / 1000;
    else if (convTo === 'mg') targetVal = baseVal * 1000;
    else if (convTo === 'ltr') targetVal = baseVal / 1000;
    else if (convTo === 'box') targetVal = baseVal / 10;

    setConvResult(`${targetVal.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${convTo}`);
  }, [convQty, convFrom, convTo]);

  // Filtered Raw Materials
  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (selectedCategoryFilter !== 'all' && m.category_id !== selectedCategoryFilter) {
        return false;
      }
      if (stockStatusFilter === 'low_stock' && !m.is_low_stock) {
        return false;
      }
      if (stockStatusFilter === 'out_of_stock' && !m.is_out_of_stock) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = m.name.toLowerCase().includes(q);
        const matchSku = m.sku.toLowerCase().includes(q);
        const matchCat = (m.category_name || '').toLowerCase().includes(q);
        const matchSupplier = m.supplier_name?.toLowerCase().includes(q);
        return matchName || matchSku || matchCat || matchSupplier;
      }
      return true;
    });
  }, [materials, selectedCategoryFilter, stockStatusFilter, searchQuery]);

  // Group filtered materials by category
  const categoryGroups = useMemo(() => {
    const visibleCategories =
      selectedCategoryFilter === 'all'
        ? categories
        : categories.filter((c) => c.id === selectedCategoryFilter);

    const groups = visibleCategories.map((cat) => {
      const items = filteredMaterials.filter((m) => m.category_id === cat.id);
      const valuationPaise = items.reduce((acc, m) => acc + m.valuation_paise, 0);
      const lowOrOutCount = items.filter((m) => m.is_low_stock || m.is_out_of_stock).length;
      return {
        category: cat,
        items,
        valuationPaise,
        lowOrOutCount,
      };
    });

    const knownCatIds = new Set(categories.map((c) => c.id));
    const orphaned = filteredMaterials.filter((m) => !knownCatIds.has(m.category_id));
    if (orphaned.length > 0 && selectedCategoryFilter === 'all') {
      groups.push({
        category: {
          id: 'cat_general',
          name: 'Uncategorized',
          description: 'Items pending category assignment',
          sort_order: 999,
        },
        items: orphaned,
        valuationPaise: orphaned.reduce((acc, m) => acc + m.valuation_paise, 0),
        lowOrOutCount: orphaned.filter((m) => m.is_low_stock || m.is_out_of_stock).length,
      });
    }

    if (
      selectedCategoryFilter === 'all' &&
      (searchQuery.trim() !== '' || stockStatusFilter !== 'all')
    ) {
      return groups.filter((g) => g.items.length > 0);
    }
    return groups;
  }, [categories, filteredMaterials, selectedCategoryFilter, searchQuery, stockStatusFilter]);

  // Clear calculation helper per row
  const computeRowPreview = (item: RawMaterialItem) => {
    const raw = stockInputs[item.id];
    if (raw === undefined || raw.trim() === '') {
      return {
        hasChange: false,
        delta: 0,
        nextStock: item.current_stock,
        nextValuationPaise: item.valuation_paise,
        valueDiffPaise: 0,
      };
    }

    const parsed = parseFloat(raw);
    if (isNaN(parsed)) {
      return {
        hasChange: false,
        delta: 0,
        nextStock: item.current_stock,
        nextValuationPaise: item.valuation_paise,
        valueDiffPaise: 0,
      };
    }

    const nextStock =
      calcMode === 'delta'
        ? Math.max(0, roundQty(item.current_stock + parsed))
        : Math.max(0, roundQty(parsed));
    const delta = roundQty(nextStock - item.current_stock);
    const nextValuationPaise = Math.round(nextStock * item.avg_purchase_cost_paise);
    const valueDiffPaise = nextValuationPaise - item.valuation_paise;

    return {
      hasChange: delta !== 0,
      delta,
      nextStock,
      nextValuationPaise,
      valueDiffPaise,
    };
  };

  // Pending summary across all materials
  const pendingSummary = useMemo(() => {
    let count = 0;
    let totalValueDiffPaise = 0;
    let totalQtyDiff = 0;
    const dirtyIds: string[] = [];

    materials.forEach((m) => {
      const preview = computeRowPreview(m);
      if (preview.hasChange) {
        count += 1;
        totalValueDiffPaise += preview.valueDiffPaise;
        totalQtyDiff = roundQty(totalQtyDiff + preview.delta);
        dirtyIds.push(m.id);
      }
    });

    return { count, totalValueDiffPaise, totalQtyDiff, dirtyIds };
  }, [materials, stockInputs, calcMode]);

  // Adjust pending input via quick step buttons (-5, -1, +1, +5)
  const handleStepInput = (item: RawMaterialItem, step: number) => {
    const raw = stockInputs[item.id];
    const currentParsed = raw !== undefined && raw.trim() !== '' ? parseFloat(raw) : NaN;

    if (calcMode === 'delta') {
      const baseDelta = isNaN(currentParsed) ? 0 : currentParsed;
      const nextDelta = roundQty(baseDelta + step);
      // Prevent dropping total stock below 0
      const clampedDelta =
        item.current_stock + nextDelta < 0 ? roundQty(-item.current_stock) : nextDelta;
      setStockInputs((prev) => ({
        ...prev,
        [item.id]: clampedDelta === 0 ? '' : String(clampedDelta),
      }));
    } else {
      const baseStock = isNaN(currentParsed) ? item.current_stock : currentParsed;
      const nextStock = Math.max(0, roundQty(baseStock + step));
      setStockInputs((prev) => ({
        ...prev,
        [item.id]: nextStock === item.current_stock ? '' : String(nextStock),
      }));
    }
  };

  // Save calculated stock updates for a list of item IDs
  const handleSaveStockUpdates = (targetIds: string[], label: string) => {
    const idSet = new Set(targetIds);
    const changedItems: RawMaterialItem[] = [];
    const newMovements: StockMovementItem[] = [];
    const nowIso = new Date().toISOString();

    const nextMaterials = materials.map((item) => {
      if (!idSet.has(item.id)) return item;
      const preview = computeRowPreview(item);
      if (!preview.hasChange) return item;

      const updated: RawMaterialItem = {
        ...item,
        current_stock: preview.nextStock,
        available_stock: preview.nextStock,
        valuation_paise: preview.nextValuationPaise,
        is_low_stock: preview.nextStock <= item.min_stock,
        is_out_of_stock: preview.nextStock <= 0,
        updated_at: nowIso,
      };
      changedItems.push(updated);

      newMovements.push({
        id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        item_id: item.id,
        item_name: item.name,
        adjustment_type:
          calcMode === 'set'
            ? 'AUDIT'
            : preview.delta > 0
            ? 'STOCK_IN'
            : 'STOCK_OUT',
        quantity: Math.abs(preview.delta),
        unit: item.base_unit,
        stock_before: item.current_stock,
        stock_after: preview.nextStock,
        reason:
          calcMode === 'set'
            ? `Physical stock count (${label})`
            : `Stock ${preview.delta > 0 ? 'added' : 'deducted'} (${label})`,
        created_at: nowIso,
      });

      return updated;
    });

    if (changedItems.length === 0) return;

    commitMaterials(nextMaterials, changedItems, newMovements);
    setStockInputs((prev) => {
      const next = { ...prev };
      targetIds.forEach((id) => delete next[id]);
      return next;
    });
    showToast(`Saved ${changedItems.length} stock update${changedItems.length > 1 ? 's' : ''} in ${label}.`);
  };

  const handleClearStockInputs = (targetIds: string[]) => {
    setStockInputs((prev) => {
      const next = { ...prev };
      targetIds.forEach((id) => delete next[id]);
      return next;
    });
  };

  // One-click restock all low/out-of-stock items in a category up to their reorder level
  const handleRestockLowInCategory = (cat: InventoryCategoryItem, items: RawMaterialItem[]) => {
    const lowItems = items.filter((m) => m.is_low_stock || m.is_out_of_stock);
    if (lowItems.length === 0) return;

    const nowIso = new Date().toISOString();
    const changedItems: RawMaterialItem[] = [];
    const newMovements: StockMovementItem[] = [];
    const lowIds = new Set(lowItems.map((m) => m.id));

    const nextMaterials = materials.map((item) => {
      if (!lowIds.has(item.id)) return item;
      const targetLevel = Math.max(item.reorder_level, item.min_stock * 2, item.min_stock + 5);
      const nextStock = roundQty(targetLevel);
      const added = Math.max(0, roundQty(nextStock - item.current_stock));
      if (added <= 0) return item;

      const updated: RawMaterialItem = {
        ...item,
        current_stock: nextStock,
        available_stock: nextStock,
        valuation_paise: Math.round(nextStock * item.avg_purchase_cost_paise),
        is_low_stock: nextStock <= item.min_stock,
        is_out_of_stock: nextStock <= 0,
        updated_at: nowIso,
      };
      changedItems.push(updated);
      newMovements.push({
        id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        item_id: item.id,
        item_name: item.name,
        adjustment_type: 'STOCK_IN',
        quantity: added,
        unit: item.base_unit,
        stock_before: item.current_stock,
        stock_after: nextStock,
        reason: `Auto-restocked low stock in ${cat.name}`,
        created_at: nowIso,
      });
      return updated;
    });

    if (changedItems.length === 0) return;
    commitMaterials(nextMaterials, changedItems, newMovements);
    showToast(`Restocked ${changedItems.length} low-stock item(s) in ${cat.name}.`);
  };

  // Bulk batch action helpers (works per-category OR for '__flat__' All Items view)
  const getBatchForm = (scopeId: string): CategoryBatchState => {
    return (
      batchFormByCat[scopeId] || {
        action: 'add_stock',
        value: '',
        targetCategoryId: categories.find((c) => c.id !== scopeId)?.id || categories[0]?.id || '',
        targetStorage:
          categories.find((c) => c.id === scopeId)?.default_storage || 'Main Kitchen Store',
        reason: '',
      }
    );
  };

  const updateBatchForm = (scopeId: string, patch: Partial<CategoryBatchState>) => {
    setBatchFormByCat((prev) => ({
      ...prev,
      [scopeId]: { ...getBatchForm(scopeId), ...patch },
    }));
  };

  const toggleSelectItemInCat = (scopeId: string, itemId: string) => {
    setSelectedByCat((prev) => {
      const current = prev[scopeId] || [];
      const exists = current.includes(itemId);
      return {
        ...prev,
        [scopeId]: exists ? current.filter((id) => id !== itemId) : [...current, itemId],
      };
    });
  };

  const toggleSelectAllInCat = (scopeId: string, items: RawMaterialItem[]) => {
    setSelectedByCat((prev) => {
      const current = prev[scopeId] || [];
      const allIds = items.map((i) => i.id);
      const allSelected = allIds.length > 0 && allIds.every((id) => current.includes(id));
      return {
        ...prev,
        [scopeId]: allSelected ? [] : allIds,
      };
    });
  };

  const computeBatchPreview = (scopeId: string, scopeItems: RawMaterialItem[]) => {
    const form = getBatchForm(scopeId);
    const selectedIds = selectedByCat[scopeId] || [];
    const targetItems =
      selectedIds.length > 0 ? scopeItems.filter((i) => selectedIds.includes(i.id)) : scopeItems;

    const numVal = parseFloat(form.value);
    const hasNumericInput =
      ['add_stock', 'deduct_stock', 'set_stock', 'cost_pct'].includes(form.action) &&
      !isNaN(numVal) &&
      (form.action === 'cost_pct' || numVal >= 0);

    let totalValueDiffPaise = 0;
    const samples: Array<{ name: string; before: number; after: number; unit: string }> = [];

    if (hasNumericInput && ['add_stock', 'deduct_stock', 'set_stock'].includes(form.action)) {
      targetItems.forEach((item, idx) => {
        const nextStock =
          form.action === 'add_stock'
            ? roundQty(item.current_stock + numVal)
            : form.action === 'deduct_stock'
            ? Math.max(0, roundQty(item.current_stock - numVal))
            : Math.max(0, roundQty(numVal));
        const nextVal = Math.round(nextStock * item.avg_purchase_cost_paise);
        totalValueDiffPaise += nextVal - item.valuation_paise;
        if (idx < 2) {
          samples.push({
            name: item.name,
            before: item.current_stock,
            after: nextStock,
            unit: item.base_unit,
          });
        }
      });
    } else if (hasNumericInput && form.action === 'cost_pct') {
      targetItems.forEach((item) => {
        const nextCost = Math.max(0, Math.round(item.avg_purchase_cost_paise * (1 + numVal / 100)));
        totalValueDiffPaise += Math.round(item.current_stock * nextCost) - item.valuation_paise;
      });
    }

    return {
      form,
      targetItems,
      hasNumericInput,
      isReadyToApply:
        targetItems.length > 0 &&
        (['move_category', 'set_storage'].includes(form.action) ||
          (hasNumericInput && (form.action !== 'set_stock' ? numVal !== 0 : true))),
      totalValueDiffPaise,
      samples,
    };
  };

  const handleApplyBatch = (
    scopeId: string,
    scopeLabel: string,
    scopeItems: RawMaterialItem[]
  ) => {
    const form = getBatchForm(scopeId);
    const selectedIds = selectedByCat[scopeId] || [];
    const targetItems =
      selectedIds.length > 0 ? scopeItems.filter((i) => selectedIds.includes(i.id)) : scopeItems;

    if (targetItems.length === 0) return;

    const numVal = parseFloat(form.value);
    if (
      ['add_stock', 'deduct_stock', 'set_stock', 'cost_pct'].includes(form.action) &&
      (isNaN(numVal) || (form.action !== 'cost_pct' && numVal < 0))
    ) {
      showToast('Enter a valid quantity or percentage for the bulk adjustment.');
      return;
    }

    const targetIds = new Set(targetItems.map((i) => i.id));
    const nowIso = new Date().toISOString();
    const changedItems: RawMaterialItem[] = [];
    const newMovements: StockMovementItem[] = [];
    const targetCategoryObj = categories.find((c) => c.id === form.targetCategoryId);

    const nextMaterials = materials.map((item) => {
      if (!targetIds.has(item.id)) return item;

      let nextStock = item.current_stock;
      let nextCostPaise = item.avg_purchase_cost_paise;
      let nextCatId = item.category_id;
      let nextCatName = item.category_name;
      let nextStorage = item.storage_location;

      if (form.action === 'add_stock') {
        nextStock = roundQty(item.current_stock + numVal);
      } else if (form.action === 'deduct_stock') {
        nextStock = Math.max(0, roundQty(item.current_stock - numVal));
      } else if (form.action === 'set_stock') {
        nextStock = Math.max(0, roundQty(numVal));
      } else if (form.action === 'cost_pct') {
        nextCostPaise = Math.max(0, Math.round(item.avg_purchase_cost_paise * (1 + numVal / 100)));
      } else if (form.action === 'move_category' && targetCategoryObj) {
        nextCatId = targetCategoryObj.id;
        nextCatName = targetCategoryObj.name;
      } else if (form.action === 'set_storage') {
        nextStorage = form.targetStorage;
      }

      const updated: RawMaterialItem = {
        ...item,
        current_stock: nextStock,
        available_stock: nextStock,
        avg_purchase_cost_paise: nextCostPaise,
        valuation_paise: Math.round(nextStock * nextCostPaise),
        category_id: nextCatId,
        category_name: nextCatName,
        storage_location: nextStorage,
        is_low_stock: nextStock <= item.min_stock,
        is_out_of_stock: nextStock <= 0,
        is_perishable: nextStorage.includes('Chiller') || nextStorage.includes('Cold'),
        updated_at: nowIso,
      };
      changedItems.push(updated);

      if (nextStock !== item.current_stock) {
        const delta = nextStock - item.current_stock;
        newMovements.push({
          id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          item_id: item.id,
          item_name: item.name,
          adjustment_type:
            form.action === 'add_stock'
              ? 'STOCK_IN'
              : form.action === 'deduct_stock'
              ? 'STOCK_OUT'
              : 'AUDIT',
          quantity: Math.abs(roundQty(delta)),
          unit: item.base_unit,
          stock_before: item.current_stock,
          stock_after: nextStock,
          reason: form.reason.trim() || `Bulk adjustment (${scopeLabel})`,
          created_at: nowIso,
        });
      }

      return updated;
    });

    commitMaterials(nextMaterials, changedItems, newMovements);
    setStockInputs((prev) => {
      const next = { ...prev };
      targetItems.forEach((it) => delete next[it.id]);
      return next;
    });
    updateBatchForm(scopeId, { value: '', reason: '' });
    setSelectedByCat((prev) => ({ ...prev, [scopeId]: [] }));
    setBatchOpenForCat((prev) => ({ ...prev, [scopeId]: false }));
    showToast(`Updated ${changedItems.length} item(s) in ${scopeLabel}.`);
  };

  // Single Stock Voucher Modal
  const handleOpenAdjust = (
    item: RawMaterialItem,
    type: 'STOCK_IN' | 'STOCK_OUT' | 'WASTAGE' | 'AUDIT' = 'STOCK_IN'
  ) => {
    setSelectedMaterialForAdjust(item);
    setAdjustType(type);
    setAdjustQty('');
    setAdjustReason(
      type === 'STOCK_IN'
        ? 'Supplier Delivery Intake'
        : type === 'WASTAGE'
        ? 'Spoilage / Prep Loss'
        : ''
    );
    setAdjustCostRupees(type === 'STOCK_IN' ? (item.avg_purchase_cost_paise / 100).toString() : '');
    setIsAdjustModalOpen(true);
  };

  const handleSaveStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMaterialForAdjust) return;

    const qty = parseFloat(adjustQty);
    if (isNaN(qty) || qty <= 0) {
      showToast('Please enter a valid positive quantity.');
      return;
    }

    const item = selectedMaterialForAdjust;
    const curr = item.current_stock;
    let newStock = curr;
    let newCostPaise = item.avg_purchase_cost_paise;

    if (adjustType === 'STOCK_IN') {
      newStock = curr + qty;
      const addedCostRupees = parseFloat(adjustCostRupees);
      if (!isNaN(addedCostRupees) && addedCostRupees > 0) {
        const addedPaise = Math.round(addedCostRupees * 100);
        const oldVal = curr * item.avg_purchase_cost_paise;
        const addedVal = qty * addedPaise;
        newCostPaise = Math.round((oldVal + addedVal) / newStock);
      }
    } else if (adjustType === 'STOCK_OUT' || adjustType === 'WASTAGE') {
      newStock = Math.max(0, curr - qty);
    } else {
      newStock = Math.max(0, qty);
    }

    newStock = roundQty(newStock);
    const newValuationPaise = Math.round(newStock * newCostPaise);

    const updatedItem: RawMaterialItem = {
      ...item,
      current_stock: newStock,
      available_stock: newStock,
      avg_purchase_cost_paise: newCostPaise,
      valuation_paise: newValuationPaise,
      is_low_stock: newStock <= item.min_stock,
      is_out_of_stock: newStock <= 0,
      updated_at: new Date().toISOString(),
    };

    const newMovement: StockMovementItem = {
      id: `adj_${Date.now()}`,
      item_id: item.id,
      item_name: item.name,
      adjustment_type: adjustType,
      quantity: qty,
      unit: item.base_unit,
      stock_before: curr,
      stock_after: newStock,
      reason: adjustReason.trim() || 'Manual Stock Adjustment',
      created_at: new Date().toISOString(),
    };

    commitMaterials(
      materials.map((m) => (m.id === item.id ? updatedItem : m)),
      [updatedItem],
      [newMovement]
    );

    setIsAdjustModalOpen(false);
    showToast(`Recorded ${adjustType.replace('_', ' ')} for ${item.name}.`);
  };

  // Edit Master Details Modal
  const openEditMaterialModal = (item: RawMaterialItem) => {
    setEditingMaterial(item);
    setEditMatName(item.name);
    setEditMatSku(item.sku);
    setEditMatCat(item.category_id);
    setEditMatStorage(item.storage_location);
    setEditMatMinStock(String(item.min_stock));
    setEditMatReorderLevel(String(item.reorder_level));
    setEditMatCostRupees(String(roundQty(item.avg_purchase_cost_paise / 100)));
  };

  const handleSaveMaterialDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial || !editMatName.trim() || !editMatSku.trim()) return;

    const minStock = Math.max(0, parseFloat(editMatMinStock) || 0);
    const reorderLevel = Math.max(minStock, parseFloat(editMatReorderLevel) || minStock * 1.5);
    const costRupees = Math.max(0, parseFloat(editMatCostRupees) || 0);
    const costPaise = Math.round(costRupees * 100);
    const catObj = categories.find((c) => c.id === editMatCat);

    const updated: RawMaterialItem = {
      ...editingMaterial,
      name: editMatName.trim(),
      sku: editMatSku.trim().toUpperCase(),
      category_id: editMatCat,
      category_name: catObj ? catObj.name : editingMaterial.category_name || 'General',
      storage_location: editMatStorage,
      min_stock: minStock,
      reorder_level: reorderLevel,
      avg_purchase_cost_paise: costPaise,
      valuation_paise: Math.round(editingMaterial.current_stock * costPaise),
      is_low_stock: editingMaterial.current_stock <= minStock,
      is_out_of_stock: editingMaterial.current_stock <= 0,
      is_perishable: editMatStorage.includes('Chiller') || editMatStorage.includes('Cold'),
      updated_at: new Date().toISOString(),
    };

    commitMaterials(
      materials.map((m) => (m.id === editingMaterial.id ? updated : m)),
      [updated]
    );
    setEditingMaterial(null);
    showToast(`Updated details for "${updated.name}".`);
  };

  // Add Raw Material
  const handleCreateRawMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatName.trim() || !newMatSku.trim()) {
      showToast('Please provide Material Name and SKU.');
      return;
    }

    const opening = parseFloat(newMatOpeningStock) || 0;
    const minStk = parseFloat(newMatMinStock) || 2.0;
    const costRupees = parseFloat(newMatCostRupees) || 100;
    const costPaise = Math.round(costRupees * 100);
    const valPaise = Math.round(opening * costPaise);
    const cat = categories.find((c) => c.id === newMatCat);

    const newItem: RawMaterialItem = {
      id: `inv_${Date.now()}`,
      name: newMatName.trim(),
      sku: newMatSku.trim().toUpperCase(),
      category_id: newMatCat,
      category_name: cat ? cat.name : 'General',
      base_unit: newMatBaseUnit,
      purchase_unit: newMatPurUnit,
      consumption_unit: newMatConsUnit,
      current_stock: opening,
      available_stock: opening,
      min_stock: minStk,
      reorder_level: minStk * 1.5,
      max_stock: minStk * 5,
      avg_purchase_cost_paise: costPaise,
      valuation_paise: valPaise,
      storage_location: newMatStorage,
      supplier_name: 'Metro Cash & Carry',
      is_low_stock: opening <= minStk,
      is_out_of_stock: opening <= 0,
      is_perishable: newMatStorage.includes('Chiller') || newMatStorage.includes('Cold'),
      updated_at: new Date().toISOString(),
    };

    const openingMovement: StockMovementItem[] =
      opening > 0
        ? [
            {
              id: `adj_${Date.now()}`,
              item_id: newItem.id,
              item_name: newItem.name,
              adjustment_type: 'STOCK_IN',
              quantity: opening,
              unit: newItem.base_unit,
              stock_before: 0,
              stock_after: opening,
              reason: 'Initial Opening Stock Setup',
              created_at: new Date().toISOString(),
            },
          ]
        : [];

    commitMaterials([newItem, ...materials], [newItem], openingMovement);
    setIsAddMaterialModalOpen(false);
    setNewMatName('');
    setNewMatSku('');
    showToast(`Added "${newItem.name}" to ${newItem.category_name}.`);
  };

  // Category CRUD Handlers
  const openAddCategoryModal = () => {
    setEditingCategory(null);
    setCatNameInput('');
    setCatDescInput('');
    setCatStorageInput('Main Kitchen Store');
    setIsCategoryModalOpen(true);
  };

  const openEditCategoryModal = (cat: InventoryCategoryItem) => {
    setEditingCategory(cat);
    setCatNameInput(cat.name);
    setCatDescInput(cat.description || '');
    setCatStorageInput(cat.default_storage || 'Main Kitchen Store');
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = catNameInput.trim();
    if (!trimmedName) return;

    const nowIso = new Date().toISOString();

    if (editingCategory) {
      const updatedCat: InventoryCategoryItem = {
        ...editingCategory,
        name: trimmedName,
        description: catDescInput.trim(),
        default_storage: catStorageInput,
        updated_at: nowIso,
      };
      const nextCats = categories.map((c) => (c.id === editingCategory.id ? updatedCat : c));
      commitCategories(nextCats, updatedCat);

      const impacted = materials.filter((m) => m.category_id === editingCategory.id);
      if (impacted.length > 0) {
        const nextMats = materials.map((m) =>
          m.category_id === editingCategory.id
            ? { ...m, category_name: trimmedName, updated_at: nowIso }
            : m
        );
        const changedMats = nextMats.filter((m) => m.category_id === editingCategory.id);
        commitMaterials(nextMats, changedMats);
      }
      showToast(`Category "${trimmedName}" updated.`);
    } else {
      const newCat: InventoryCategoryItem = {
        id: `cat_${Date.now()}`,
        name: trimmedName,
        description: catDescInput.trim() || 'Raw material inventory category',
        default_storage: catStorageInput,
        sort_order: categories.length + 1,
        item_count: 0,
        updated_at: nowIso,
      };
      commitCategories([...categories, newCat], newCat);
      showToast(`Category "${trimmedName}" created.`);
    }

    setIsCategoryModalOpen(false);
  };

  const handleDeleteCategory = async (cat: InventoryCategoryItem) => {
    if (categories.length <= 1) {
      showToast('At least one inventory category must remain.');
      return;
    }

    const linkedItems = materials.filter((m) => m.category_id === cat.id);
    const fallbackCat = categories.find((c) => c.id !== cat.id);

    if (linkedItems.length > 0 && fallbackCat) {
      const reassigned = materials.map((m) =>
        m.category_id === cat.id
          ? {
              ...m,
              category_id: fallbackCat.id,
              category_name: fallbackCat.name,
              updated_at: new Date().toISOString(),
            }
          : m
      );
      const changed = reassigned.filter(
        (m) => m.category_id === fallbackCat.id && linkedItems.some((l) => l.id === m.id)
      );
      commitMaterials(reassigned, changed);
    }

    const nextCats = categories.filter((c) => c.id !== cat.id);
    commitCategories(nextCats);
    if (selectedCategoryFilter === cat.id) setSelectedCategoryFilter('all');

    if (auth.currentUser) {
      const docId = sanitizeDocId(`${restaurantId}_${cat.id}`);
      try {
        await deleteDoc(doc(db, 'inventoryCategories', docId));
      } catch {
        // Local state already updated
      }
    }

    showToast(
      linkedItems.length > 0 && fallbackCat
        ? `Removed "${cat.name}" and moved ${linkedItems.length} item(s) to ${fallbackCat.name}.`
        : `Removed category "${cat.name}".`
    );
  };

  const jumpToUpdateCategory = (catId: string) => {
    setSelectedCategoryFilter(catId);
    setMaterialsViewMode('by_category');
    setCollapsedCategories((prev) => ({ ...prev, [catId]: false }));
    setActiveSubTab('materials');
  };

  // Voucher live preview calculation for Modal 1
  const voucherPreview = useMemo(() => {
    if (!selectedMaterialForAdjust) return null;
    const qty = parseFloat(adjustQty);
    const validQty = !isNaN(qty) && qty > 0 ? qty : 0;
    const curr = selectedMaterialForAdjust.current_stock;
    let nextStock = curr;
    let nextCostPaise = selectedMaterialForAdjust.avg_purchase_cost_paise;

    if (adjustType === 'STOCK_IN') {
      nextStock = curr + validQty;
      const rate = parseFloat(adjustCostRupees);
      if (!isNaN(rate) && rate > 0 && nextStock > 0) {
        const addedPaise = Math.round(rate * 100);
        nextCostPaise = Math.round(
          (curr * selectedMaterialForAdjust.avg_purchase_cost_paise + validQty * addedPaise) /
            nextStock
        );
      }
    } else if (adjustType === 'STOCK_OUT' || adjustType === 'WASTAGE') {
      newStockCalc: {
        nextStock = Math.max(0, curr - validQty);
        break newStockCalc;
      }
    } else {
      nextStock = Math.max(0, validQty);
    }

    nextStock = roundQty(nextStock);
    const nextVal = Math.round(nextStock * nextCostPaise);
    return {
      curr,
      validQty,
      nextStock,
      nextCostPaise,
      nextVal,
      valDiff: nextVal - selectedMaterialForAdjust.valuation_paise,
    };
  }, [selectedMaterialForAdjust, adjustType, adjustQty, adjustCostRupees]);

  const renderBulkAdjustmentPanel = (
    scopeId: string,
    scopeLabel: string,
    scopeItems: RawMaterialItem[]
  ) => {
    const selectedIds = selectedByCat[scopeId] || [];
    const { form, targetItems, hasNumericInput, isReadyToApply, totalValueDiffPaise, samples } =
      computeBatchPreview(scopeId, scopeItems);
    const isStockMathAction = ['add_stock', 'deduct_stock', 'set_stock'].includes(form.action);
    const isMoreAction = ['cost_pct', 'move_category', 'set_storage'].includes(form.action);
    const presets = form.action === 'cost_pct' ? [-5, 5, 10] : [5, 10, 25];

    return (
      <div className="px-5 py-4 bg-orange-50/70 border-b border-orange-200 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-stone-900 text-xs">
              {selectedIds.length > 0
                ? `Bulk Adjust ${targetItems.length} Selected Item${targetItems.length > 1 ? 's' : ''}`
                : `Bulk Adjust All ${targetItems.length} Items in ${scopeLabel}`}
            </span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedByCat((prev) => ({ ...prev, [scopeId]: [] }))}
                className="text-orange-700 hover:text-orange-900 font-semibold underline underline-offset-2"
              >
                Clear Selection
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedByCat((prev) => ({ ...prev, [scopeId]: [] }));
              setBatchOpenForCat((prev) => ({ ...prev, [scopeId]: false }));
            }}
            className="text-stone-500 hover:text-stone-900 font-medium inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Plain-English Segmented Action Buttons */}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">
              1. Choose Adjustment
            </label>
            <div className="inline-flex items-center bg-white border border-stone-300 rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => updateBatchForm(scopeId, { action: 'add_stock' })}
                className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                  form.action === 'add_stock'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                + Add Stock
              </button>
              <button
                type="button"
                onClick={() => updateBatchForm(scopeId, { action: 'deduct_stock' })}
                className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                  form.action === 'deduct_stock'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                - Deduct Stock
              </button>
              <button
                type="button"
                onClick={() => updateBatchForm(scopeId, { action: 'set_stock' })}
                className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                  form.action === 'set_stock'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                = Set Stock
              </button>
              <button
                type="button"
                onClick={() =>
                  updateBatchForm(scopeId, {
                    action: isMoreAction ? form.action : 'cost_pct',
                  })
                }
                className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                  isMoreAction
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                Rate / Move
              </button>
            </div>
          </div>

          {isMoreAction && (
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Field to Change
              </label>
              <select
                value={form.action}
                onChange={(e) =>
                  updateBatchForm(scopeId, {
                    action: e.target.value as CategoryBatchState['action'],
                  })
                }
                className="bg-white border border-stone-300 text-stone-900 text-xs font-semibold rounded-xl px-3 py-2 focus:outline-none focus:border-orange-500"
              >
                <option value="cost_pct">Adjust Cost (%)</option>
                <option value="move_category">Move Category</option>
                <option value="set_storage">Change Storage Zone</option>
              </select>
            </div>
          )}

          {(isStockMathAction || form.action === 'cost_pct') && (
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                {form.action === 'add_stock'
                  ? '2. Qty to Add to Each'
                  : form.action === 'deduct_stock'
                  ? '2. Qty to Deduct from Each'
                  : form.action === 'set_stock'
                  ? '2. New Stock for Each'
                  : '2. Cost Change (%)'}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min={form.action === 'cost_pct' ? undefined : '0'}
                  placeholder={form.action === 'cost_pct' ? 'e.g. 5' : 'e.g. 10'}
                  value={form.value}
                  onChange={(e) => updateBatchForm(scopeId, { value: e.target.value })}
                  className="w-28 bg-white border-2 border-stone-300 focus:border-orange-500 text-stone-900 font-mono font-bold text-sm rounded-xl px-3 py-1.5 tabular-nums focus:outline-none"
                />
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => updateBatchForm(scopeId, { value: String(p) })}
                    className="px-2.5 py-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 rounded-xl font-mono font-bold text-xs tabular-nums transition"
                  >
                    {form.action === 'cost_pct' ? `${p > 0 ? '+' : ''}${p}%` : p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {form.action === 'move_category' && (
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                New Category
              </label>
              <select
                value={form.targetCategoryId}
                onChange={(e) => updateBatchForm(scopeId, { targetCategoryId: e.target.value })}
                className="bg-white border border-stone-300 text-stone-900 text-xs font-semibold rounded-xl px-3 py-2 focus:outline-none focus:border-orange-500"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.action === 'set_storage' && (
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Storage Zone
              </label>
              <select
                value={form.targetStorage}
                onChange={(e) => updateBatchForm(scopeId, { targetStorage: e.target.value })}
                className="bg-white border border-stone-300 text-stone-900 text-xs font-semibold rounded-xl px-3 py-2 focus:outline-none focus:border-orange-500"
              >
                {STORAGE_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex-1 min-w-[160px]">
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">
              3. Note (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Morning delivery / weekly audit"
              value={form.reason}
              onChange={(e) => updateBatchForm(scopeId, { reason: e.target.value })}
              className="w-full bg-white border border-stone-300 text-stone-900 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-orange-500"
            />
          </div>

          <button
            type="button"
            disabled={!isReadyToApply}
            onClick={() => handleApplyBatch(scopeId, scopeLabel, scopeItems)}
            className={`px-4 py-2 font-semibold rounded-xl transition whitespace-nowrap shadow-xs inline-flex items-center gap-1.5 ${
              isReadyToApply
                ? 'bg-orange-600 hover:bg-orange-700 text-white'
                : 'bg-stone-200 text-stone-400 cursor-not-allowed'
            }`}
          >
            <Check className="w-4 h-4" />
            <span>
              Apply to {targetItems.length} {targetItems.length === 1 ? 'Item' : 'Items'}
            </span>
          </button>
        </div>

        {/* Immediate Live Impact Preview Before Applying */}
        {hasNumericInput && (samples.length > 0 || totalValueDiffPaise !== 0) && (
          <div className="bg-white border border-orange-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-stone-700">
              <span className="font-bold text-stone-900">Live Preview:</span>
              {samples.map((s, idx) => (
                <React.Fragment key={s.name}>
                  {idx > 0 && (
                    <span className="text-stone-300" aria-hidden="true">
                      &middot;
                    </span>
                  )}
                  <span className="font-mono tabular-nums">
                    {s.name}: <span className="text-stone-400 line-through">{s.before}</span>{' '}
                    &rarr;{' '}
                    <strong
                      className={
                        s.after > s.before
                          ? 'text-emerald-700'
                          : s.after < s.before
                          ? 'text-amber-700'
                          : 'text-stone-900'
                      }
                    >
                      {s.after} {s.unit}
                    </strong>
                  </span>
                </React.Fragment>
              ))}
              {targetItems.length > 2 && (
                <span className="text-stone-500">
                  +{targetItems.length - 2} more item{targetItems.length - 2 > 1 ? 's' : ''}
                </span>
              )}
            </div>

            <div className="font-mono font-bold tabular-nums">
              Total Value Impact:{' '}
              <span className={totalValueDiffPaise >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                {totalValueDiffPaise >= 0 ? '+' : '-'}
                {formatPaise(Math.abs(totalValueDiffPaise))}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMaterialRow = (
    item: RawMaterialItem,
    scopeIdForSelection?: string,
    showCategoryTag = false
  ) => {
    const preview = computeRowPreview(item);
    const inputValue = stockInputs[item.id] ?? '';
    const isChecked = scopeIdForSelection
      ? (selectedByCat[scopeIdForSelection] || []).includes(item.id)
      : false;
    const recentUpdate = recentlyUpdatedMap[item.id];

    const currIsOut = item.current_stock <= 0;
    const currIsLow = !currIsOut && item.current_stock <= item.min_stock;
    const previewStatusIsOut = preview.nextStock <= 0;
    const previewStatusIsLow = !previewStatusIsOut && preview.nextStock <= item.min_stock;

    const statusWillChange =
      preview.hasChange &&
      (currIsOut !== previewStatusIsOut || currIsLow !== previewStatusIsLow);

    const maxScale = Math.max(
      item.max_stock || 0,
      item.reorder_level * 2,
      item.current_stock,
      preview.nextStock,
      10
    );
    const currentBarPct = Math.min(100, Math.max(0, (item.current_stock / maxScale) * 100));
    const previewBarPct = Math.min(100, Math.max(0, (preview.nextStock / maxScale) * 100));

    return (
      <tr
        key={item.id}
        className={`transition-colors duration-200 ${
          preview.hasChange
            ? preview.delta > 0
              ? 'bg-emerald-50/50'
              : 'bg-amber-50/60'
            : recentUpdate
            ? 'bg-emerald-50/70'
            : 'hover:bg-stone-50'
        }`}
      >
        {/* 1. Ingredient & Meta */}
        <td className="py-3.5 px-4 align-top">
          <div className="flex items-start gap-2.5">
            {scopeIdForSelection && (
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggleSelectItemInCat(scopeIdForSelection, item.id)}
                aria-label={`Select ${item.name}`}
                className="mt-1 w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="font-bold text-stone-900 text-sm leading-snug">{item.name}</div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-stone-500">
                <span className="font-mono text-stone-600 whitespace-nowrap">{item.sku}</span>
                <span aria-hidden="true">&middot;</span>
                <span className="whitespace-nowrap">{item.storage_location}</span>
                {showCategoryTag && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-medium text-stone-700 whitespace-nowrap">
                      {item.category_name || 'General'}
                    </span>
                  </>
                )}
                {item.is_perishable && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="text-amber-700 font-medium whitespace-nowrap">Perishable</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </td>

        {/* 2. Stock Level with Live Visual Progress & Status Transition */}
        <td className="py-3.5 px-4 align-top whitespace-nowrap">
          {preview.hasChange ? (
            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xs text-stone-400 line-through">
                {item.current_stock.toLocaleString('en-IN')}
              </span>
              <span className="text-stone-400">&rarr;</span>
              <span
                className={`font-black text-sm ${
                  preview.delta > 0 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {preview.nextStock.toLocaleString('en-IN')} {item.base_unit}
              </span>
              <span
                className={`text-[11px] font-bold ${
                  preview.delta > 0 ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                ({preview.delta > 0 ? '+' : ''}
                {preview.delta})
              </span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2 font-mono tabular-nums">
              <span className="font-extrabold text-stone-900 text-sm">
                {item.current_stock.toLocaleString('en-IN')} {item.base_unit}
              </span>
              {recentUpdate && (
                <span className="text-[11px] font-bold text-emerald-700">
                  Saved ({recentUpdate.before} &rarr; {recentUpdate.after})
                </span>
              )}
            </div>
          )}

          {/* Animated Live Stock Bar */}
          <div className="mt-1.5 w-32 h-1.5 bg-stone-200 rounded-full overflow-hidden flex">
            {preview.hasChange ? (
              preview.delta > 0 ? (
                <>
                  <div
                    className="h-full bg-stone-500 transition-all duration-200"
                    style={{ width: `${currentBarPct}%` }}
                  />
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${Math.max(0, previewBarPct - currentBarPct)}%` }}
                  />
                </>
              ) : (
                <>
                  <div
                    className={`h-full transition-all duration-200 ${
                      previewStatusIsOut
                        ? 'bg-red-500'
                        : previewStatusIsLow
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{ width: `${previewBarPct}%` }}
                  />
                  <div
                    className="h-full bg-red-200 transition-all duration-200"
                    style={{ width: `${Math.max(0, currentBarPct - previewBarPct)}%` }}
                  />
                </>
              )
            ) : (
              <div
                className={`h-full transition-all duration-300 ${
                  currIsOut ? 'bg-red-500' : currIsLow ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
                style={{ width: `${currentBarPct}%` }}
              />
            )}
          </div>

          <div className="flex items-center gap-2 mt-1 text-xs">
            <span className="text-stone-500 tabular-nums">
              Min: {item.min_stock} {item.base_unit}
            </span>
            <span aria-hidden="true" className="text-stone-300">
              &middot;
            </span>
            {statusWillChange ? (
              <span className="inline-flex items-center gap-1 font-bold text-stone-900">
                <span className="text-stone-400">
                  {currIsOut ? 'Out' : currIsLow ? 'Low' : 'In Stock'}
                </span>
                <span>&rarr;</span>
                <span
                  className={
                    previewStatusIsOut
                      ? 'text-red-700'
                      : previewStatusIsLow
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }
                >
                  {previewStatusIsOut ? 'Out of Stock' : previewStatusIsLow ? 'Low Stock' : 'In Stock'}
                </span>
              </span>
            ) : previewStatusIsOut ? (
              <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                <XCircle className="w-3.5 h-3.5" />
                Out of Stock
              </span>
            ) : previewStatusIsLow ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                Low Stock
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                In Stock
              </span>
            )}
          </div>
        </td>

        {/* 3. Rate & Total Value (updates immediately on edit) */}
        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
          {preview.hasChange ? (
            <>
              <div className="font-black text-stone-900 text-sm font-mono tabular-nums">
                {formatPaise(preview.nextValuationPaise)}
              </div>
              <div
                className={`text-xs font-mono font-bold tabular-nums mt-0.5 ${
                  preview.valueDiffPaise >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {preview.valueDiffPaise >= 0 ? '+' : '-'}
                {formatPaise(Math.abs(preview.valueDiffPaise))}
              </div>
            </>
          ) : (
            <>
              <div className="font-bold text-stone-900 text-sm font-mono tabular-nums">
                {formatPaise(item.valuation_paise)}
              </div>
              <div className="text-xs text-stone-500 font-mono tabular-nums mt-1">
                {formatPaise(item.avg_purchase_cost_paise)} / {item.base_unit}
              </div>
            </>
          )}
        </td>

        {/* 4. Easy Stock Update + Live Calculation */}
        <td className="py-3.5 px-4 align-top">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleStepInput(item, -5)}
              title="Subtract 5"
              className="px-2 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 rounded-lg text-xs font-mono font-bold tabular-nums transition"
            >
              -5
            </button>
            <button
              type="button"
              onClick={() => handleStepInput(item, -1)}
              title="Subtract 1"
              className="px-2 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-lg text-xs font-mono font-bold tabular-nums transition"
            >
              -1
            </button>

            <div className="relative flex items-center">
              <input
                type="number"
                step="0.1"
                min={calcMode === 'set' ? '0' : undefined}
                placeholder={calcMode === 'delta' ? '+/- Qty' : String(item.current_stock)}
                value={inputValue}
                onChange={(e) =>
                  setStockInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                }
                aria-label={
                  calcMode === 'delta'
                    ? `Add or deduct stock for ${item.name}`
                    : `Set new stock count for ${item.name}`
                }
                className={`w-22 px-2.5 py-1.5 rounded-lg text-right text-sm font-mono font-bold text-stone-900 tabular-nums focus:outline-none transition ${
                  preview.hasChange
                    ? preview.delta > 0
                      ? 'bg-white border-2 border-emerald-500 ring-2 ring-emerald-500/15'
                      : 'bg-white border-2 border-amber-500 ring-2 ring-amber-500/15'
                    : 'bg-white border border-stone-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                }`}
              />
              <span className="ml-1 text-xs text-stone-500 font-medium w-6">
                {item.base_unit}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleStepInput(item, 1)}
              title="Add 1"
              className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-mono font-bold tabular-nums transition"
            >
              +1
            </button>
            <button
              type="button"
              onClick={() => handleStepInput(item, 5)}
              title="Add 5"
              className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-mono font-bold tabular-nums transition"
            >
              +5
            </button>
          </div>

          {/* Crystal-Clear Calculation Readout */}
          {preview.hasChange ? (
            <div className="mt-1.5 text-[11px] font-medium tabular-nums text-stone-600 font-mono">
              {item.current_stock} {preview.delta >= 0 ? '+' : '-'} {Math.abs(preview.delta)} ={' '}
              <strong className="text-stone-900">
                {preview.nextStock} {item.base_unit}
              </strong>{' '}
              &middot; Rate {formatPaise(item.avg_purchase_cost_paise)}/{item.base_unit}
            </div>
          ) : (
            <div className="mt-1 text-[11px] text-stone-400">
              {calcMode === 'delta'
                ? 'Tap -5 / -1 / +1 / +5 or type qty'
                : 'Type final shelf stock count'}
            </div>
          )}
        </td>

        {/* 5. Actions (Never clipped!) */}
        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
          <div className="inline-flex items-center justify-end gap-1.5">
            {preview.hasChange ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handleSaveStockUpdates([item.id], item.category_name || 'Inventory')
                  }
                  className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-lg transition inline-flex items-center gap-1 shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => handleClearStockInputs([item.id])}
                  title="Undo change"
                  className="p-1.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-lg transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenAdjust(item, 'STOCK_IN')}
                  className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg transition"
                >
                  + Receive
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenAdjust(item, 'WASTAGE')}
                  className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold rounded-lg transition"
                >
                  Waste
                </button>
                <button
                  type="button"
                  onClick={() => openEditMaterialModal(item)}
                  title="Edit rate, min stock, or category"
                  className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 border border-stone-200 rounded-lg transition"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 text-stone-900">
      {/* 1. Clean Light Header Banner matching Admin Panel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600 shrink-0">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-stone-900 tracking-tight">
              Inventory &amp; Stock Manager
            </h1>
            <p className="text-xs text-stone-500 mt-0.5">
              Update raw material stock by category with instant quantity &amp; rupee value calculation.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveSubTab('bills')}
            className={`flex items-center gap-1.5 px-3.5 py-2.5 border rounded-xl text-xs font-semibold transition whitespace-nowrap ${
              activeSubTab === 'bills'
                ? 'bg-stone-900 border-stone-900 text-white'
                : 'bg-white hover:bg-stone-50 border-stone-300 text-stone-700'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Bills &amp; Tally</span>
          </button>

          <button
            type="button"
            onClick={openAddCategoryModal}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-stone-50 border border-stone-300 text-stone-700 rounded-xl text-xs font-semibold transition whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            <span>New Category</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNewMatCat(
                selectedCategoryFilter !== 'all'
                  ? selectedCategoryFilter
                  : categories[0]?.id || 'cat_dairy'
              );
              setIsAddMaterialModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-semibold shadow-xs transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Raw Material</span>
          </button>
        </div>
      </div>

      {/* Live Feedback Notice */}
      {statusNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-700 hover:text-emerald-950"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Calculation Save Bar */}
      {pendingSummary.count > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 bg-orange-50 border border-orange-300 rounded-2xl shadow-xs">
          <div className="text-xs text-stone-800 flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="text-stone-900">
              {pendingSummary.count} unsaved stock change{pendingSummary.count > 1 ? 's' : ''}
            </strong>
            <span className="text-stone-400" aria-hidden="true">
              &middot;
            </span>
            <span className="font-mono tabular-nums">
              Net Qty:{' '}
              <strong
                className={
                  pendingSummary.totalQtyDiff >= 0 ? 'text-emerald-700' : 'text-amber-700'
                }
              >
                {pendingSummary.totalQtyDiff >= 0 ? '+' : ''}
                {pendingSummary.totalQtyDiff}
              </strong>
            </span>
            <span className="text-stone-400" aria-hidden="true">
              &middot;
            </span>
            <span className="font-mono tabular-nums">
              Value Impact:{' '}
              <strong
                className={
                  pendingSummary.totalValueDiffPaise >= 0 ? 'text-emerald-700' : 'text-red-700'
                }
              >
                {pendingSummary.totalValueDiffPaise >= 0 ? '+' : '-'}
                {formatPaise(Math.abs(pendingSummary.totalValueDiffPaise))}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleClearStockInputs(pendingSummary.dirtyIds)}
              className="px-3 py-2 bg-white hover:bg-stone-50 border border-stone-300 text-stone-700 rounded-xl text-xs font-semibold transition"
            >
              Discard All
            </button>
            <button
              type="button"
              onClick={() => handleSaveStockUpdates(pendingSummary.dirtyIds, 'All Categories')}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-semibold shadow-xs transition inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>Save All Changes ({pendingSummary.count})</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. High-Contrast Top Metric KPI Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span>Total Stock Value</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-stone-900 font-mono tabular-nums">
            {formatPaise(metrics.totalValuationPaise)}
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            Across {metrics.totalMaterials} ingredients
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span>Inventory Categories</span>
            <Boxes className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-stone-900 tabular-nums">
            {metrics.totalCategories} Groups
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            Organized by kitchen storage
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('materials');
            setStockStatusFilter(stockStatusFilter === 'low_stock' ? 'all' : 'low_stock');
          }}
          className={`text-left border rounded-2xl p-4 shadow-xs transition ${
            metrics.lowStockCount + metrics.outOfStockCount > 0
              ? 'bg-amber-50 border-amber-300 hover:border-amber-400'
              : 'bg-white border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold mb-1">
            <span
              className={
                metrics.lowStockCount + metrics.outOfStockCount > 0
                  ? 'text-amber-900'
                  : 'text-stone-500'
              }
            >
              Low &amp; Out Warnings
            </span>
            <AlertTriangle
              className={`w-4 h-4 ${
                metrics.lowStockCount + metrics.outOfStockCount > 0
                  ? 'text-amber-700'
                  : 'text-stone-400'
              }`}
            />
          </div>
          <div className="text-2xl font-black text-amber-950 tabular-nums">
            {metrics.lowStockCount + metrics.outOfStockCount}{' '}
            {metrics.lowStockCount + metrics.outOfStockCount === 1 ? 'Item' : 'Items'}
          </div>
          <div className="text-[11px] text-amber-800 mt-1">
            {stockStatusFilter === 'low_stock'
              ? 'Filtered to low stock (click to clear)'
              : 'Click to filter low stock items'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('suppliers')}
          className="text-left bg-white border border-stone-200 hover:border-stone-300 rounded-2xl p-4 shadow-xs transition"
        >
          <div className="flex items-center justify-between text-stone-500 text-xs font-medium mb-1">
            <span>Suppliers Directory</span>
            <Truck className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-stone-900 tabular-nums">
            {metrics.totalSuppliers} Vendors
          </div>
          <div className="text-[11px] text-stone-500 mt-1">Rates &amp; credit terms</div>
        </button>
      </div>

      {/* 3. Sub-Navigation Tabs */}
      <div className="flex items-center gap-1.5 border-b border-stone-200 overflow-x-auto pb-2 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveSubTab('materials')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'materials'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 border border-stone-200 hover:text-stone-900'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Update Stock by Category ({materials.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('recipes_kot')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'recipes_kot'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'bg-white text-emerald-800 border border-emerald-200 hover:border-emerald-400'
          }`}
        >
          <ChefHat className="w-4 h-4" />
          <span>Recipes (BOM) &amp; KOT Auto-Calc</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('bills')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'bills'
              ? 'bg-orange-600 text-white shadow-xs'
              : 'bg-white text-stone-700 border border-stone-200 hover:border-orange-300 hover:text-orange-700'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Bills &amp; Tally Checklist ({bills.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('categories')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'categories'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 border border-stone-200 hover:text-stone-900'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Manage Categories ({categories.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('units')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'units'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 border border-stone-200 hover:text-stone-900'
          }`}
        >
          <Scale className="w-4 h-4" />
          <span>Unit Calculator</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('suppliers')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'suppliers'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 border border-stone-200 hover:text-stone-900'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Suppliers ({suppliers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('adjustments')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl transition whitespace-nowrap shrink-0 ${
            activeSubTab === 'adjustments'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 border border-stone-200 hover:text-stone-900'
          }`}
        >
          <ArrowUpDown className="w-4 h-4" />
          <span>Stock History ({adjustments.length})</span>
        </button>
      </div>

      {/* 4. Tab 1: Easy Category-Based Stock Update */}
      {activeSubTab === 'materials' && (
        <div className="space-y-4">
          {/* Search + Clear Update Mode Bar */}
          <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  placeholder="Search ingredient name, SKU, or category..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Calculator Mode Toggle */}
                <div className="flex items-center bg-stone-100 border border-stone-200 rounded-xl p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => handleSwitchCalcMode('delta')}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                      calcMode === 'delta'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Add / Deduct (+ / -)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchCalcMode('set')}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                      calcMode === 'set'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Set Final Count (=)
                  </button>
                </div>

                {/* View Switcher */}
                <div className="flex items-center bg-stone-100 border border-stone-200 rounded-xl p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setMaterialsViewMode('by_category')}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                      materialsViewMode === 'by_category'
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    By Category
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsViewMode('flat')}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                      materialsViewMode === 'flat'
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    All Items List
                  </button>
                </div>

                <select
                  value={stockStatusFilter}
                  onChange={(e) =>
                    setStockStatusFilter(e.target.value as 'all' | 'low_stock' | 'out_of_stock')
                  }
                  aria-label="Filter by stock status"
                  className="bg-stone-50 border border-stone-200 text-stone-700 text-xs font-medium rounded-xl px-3 py-2 focus:outline-none focus:border-orange-500"
                >
                  <option value="all">All Stock Levels</option>
                  <option value="low_stock">Low Stock Only</option>
                  <option value="out_of_stock">Out of Stock Only</option>
                </select>
              </div>
            </div>

            {/* Plain-English Guide Line */}
            <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200/80 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <span>
                {calcMode === 'delta' ? (
                  <>
                    <strong>Add / Deduct Mode:</strong> Use <strong>+1</strong> / <strong>+5</strong> or type a quantity (e.g. <code className="font-mono bg-white px-1 rounded border border-stone-200">5</code> or <code className="font-mono bg-white px-1 rounded border border-stone-200">-2</code>) to auto-calculate new stock and value, then click <strong>Save</strong>.
                  </>
                ) : (
                  <>
                    <strong>Set Final Count Mode:</strong> Type the exact physical stock counted on the shelf; the system calculates the difference and rupee value automatically.
                  </>
                )}
              </span>

              {materialsViewMode === 'by_category' && (
                <button
                  type="button"
                  onClick={() => {
                    const allCollapsed = categories.every((c) => collapsedCategories[c.id]);
                    const next: Record<string, boolean> = {};
                    categories.forEach((c) => {
                      next[c.id] = !allCollapsed;
                    });
                    setCollapsedCategories(next);
                  }}
                  className="text-orange-600 hover:text-orange-700 font-semibold whitespace-nowrap"
                >
                  {categories.every((c) => collapsedCategories[c.id])
                    ? 'Expand All Categories'
                    : 'Collapse All'}
                </button>
              )}
            </div>
          </div>

          {/* Category Quick-Jump Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('all')}
              className={`px-3.5 py-2 rounded-xl font-semibold whitespace-nowrap shrink-0 border transition ${
                selectedCategoryFilter === 'all'
                  ? 'bg-orange-600 border-orange-600 text-white shadow-xs'
                  : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
              }`}
            >
              All Categories ({materials.length})
            </button>
            {categories.map((cat) => {
              const catItems = materials.filter((m) => m.category_id === cat.id);
              const lowCount = catItems.filter((m) => m.is_low_stock || m.is_out_of_stock).length;
              const active = selectedCategoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategoryFilter(cat.id);
                    setCollapsedCategories((prev) => ({ ...prev, [cat.id]: false }));
                  }}
                  className={`px-3.5 py-2 rounded-xl font-semibold whitespace-nowrap shrink-0 border transition inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-orange-600 border-orange-600 text-white shadow-xs'
                      : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span className="text-[11px] opacity-80 tabular-nums">({catItems.length})</span>
                  {lowCount > 0 && (
                    <span
                      className={`text-[11px] font-bold tabular-nums ${
                        active ? 'text-amber-100' : 'text-amber-700'
                      }`}
                    >
                      · {lowCount} Low
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* BY CATEGORY VIEW */}
          {materialsViewMode === 'by_category' ? (
            <div className="space-y-4">
              {categoryGroups.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl py-10 text-center text-stone-500 text-xs">
                  No categories or raw materials match your search filter.
                </div>
              ) : (
                categoryGroups.map(({ category, items, valuationPaise, lowOrOutCount }) => {
                  const isCollapsed = Boolean(collapsedCategories[category.id]);
                  const catItemIds = items.map((i) => i.id);
                  const catDirtyItems = items.filter((i) => computeRowPreview(i).hasChange);
                  const catProjectedVal = items.reduce(
                    (acc, i) => acc + computeRowPreview(i).nextValuationPaise,
                    0
                  );
                  const selectedInThisCat = selectedByCat[category.id] || [];
                  const isBatchOpen =
                    Boolean(batchOpenForCat[category.id]) || selectedInThisCat.length > 0;
                  const allChecked =
                    items.length > 0 && items.every((i) => selectedInThisCat.includes(i.id));

                  return (
                    <div
                      key={category.id}
                      className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs"
                    >
                      {/* Category Group Header */}
                      <div className="px-5 py-4 bg-stone-50 border-b border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedCategories((prev) => ({
                                ...prev,
                                [category.id]: !isCollapsed,
                              }))
                            }
                            className="mt-0.5 p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition shrink-0"
                            aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${category.name}`}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <h3 className="text-base font-extrabold text-stone-900">
                                {category.name}
                              </h3>
                              <span className="text-xs font-medium text-stone-500 tabular-nums">
                                {items.length} {items.length === 1 ? 'item' : 'items'}
                              </span>
                              <span className="text-stone-300" aria-hidden="true">
                                &middot;
                              </span>
                              <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
                                {formatPaise(valuationPaise)}
                              </span>
                              {catDirtyItems.length > 0 && (
                                <>
                                  <span className="text-stone-400">&rarr;</span>
                                  <span className="text-xs font-mono font-bold text-orange-700 tabular-nums">
                                    New: {formatPaise(catProjectedVal)}
                                  </span>
                                </>
                              )}
                              {lowOrOutCount > 0 && (
                                <>
                                  <span className="text-stone-300" aria-hidden="true">
                                    &middot;
                                  </span>
                                  <span className="text-xs font-bold text-amber-700 tabular-nums">
                                    {lowOrOutCount} Low Stock
                                  </span>
                                </>
                              )}
                            </div>
                            {category.description && (
                              <p className="text-xs text-stone-500 mt-0.5">
                                {category.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Category Action Controls */}
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          {catDirtyItems.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveStockUpdates(catItemIds, category.name)}
                                className="px-3.5 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Save Category ({catDirtyItems.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => handleClearStockInputs(catItemIds)}
                                className="px-3 py-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-700 text-xs font-semibold rounded-xl transition whitespace-nowrap"
                              >
                                Clear
                              </button>
                            </>
                          )}

                          {lowOrOutCount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleRestockLowInCategory(category, items)}
                              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition whitespace-nowrap shadow-xs"
                            >
                              Restock Low ({lowOrOutCount})
                            </button>
                          )}

                          {items.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setBatchOpenForCat((prev) => ({
                                  ...prev,
                                  [category.id]: !Boolean(prev[category.id]),
                                }))
                              }
                              className={`px-3 py-2 border text-xs font-semibold rounded-xl transition whitespace-nowrap ${
                                isBatchOpen
                                  ? 'bg-stone-900 border-stone-900 text-white'
                                  : 'bg-white hover:bg-stone-100 border-stone-300 text-stone-700'
                              }`}
                            >
                              {selectedInThisCat.length > 0
                                ? `Bulk Adjust (${selectedInThisCat.length})`
                                : isBatchOpen
                                ? 'Hide Bulk Adjust'
                                : 'Bulk Adjust'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setNewMatCat(category.id);
                              setNewMatStorage(category.default_storage || 'Main Kitchen Store');
                              setIsAddMaterialModalOpen(true);
                            }}
                            className="px-3 py-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-700 text-xs font-semibold rounded-xl transition inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Item
                          </button>
                        </div>
                      </div>

                      {/* Intuitive Category Bulk Adjustment Panel (auto-opens when checkboxes ticked or Bulk Adjust clicked) */}
                      {!isCollapsed &&
                        isBatchOpen &&
                        items.length > 0 &&
                        renderBulkAdjustmentPanel(category.id, category.name, items)}

                      {/* Clean 5-Column Stock Table (Fits comfortably without horizontal clipping!) */}
                      {!isCollapsed && (
                        <div className="overflow-x-auto">
                          {items.length === 0 ? (
                            <div className="py-6 px-5 flex items-center justify-between text-xs text-stone-500">
                              <span>No ingredients assigned to {category.name} yet.</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setNewMatCat(category.id);
                                  setNewMatStorage(
                                    category.default_storage || 'Main Kitchen Store'
                                  );
                                  setIsAddMaterialModalOpen(true);
                                }}
                                className="text-orange-600 hover:text-orange-700 font-semibold"
                              >
                                + Add first item to {category.name}
                              </button>
                            </div>
                          ) : (
                            <table className="w-full text-left text-xs border-collapse">
                              <thead className="bg-stone-50/70 text-stone-500 font-semibold border-b border-stone-200 text-[11px]">
                                <tr>
                                  <th className="py-2.5 px-4">
                                    <label className="inline-flex items-center gap-2 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={allChecked}
                                        onChange={() => toggleSelectAllInCat(category.id, items)}
                                        aria-label={`Select all items in ${category.name}`}
                                        className="w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500"
                                      />
                                      <span>Ingredient</span>
                                    </label>
                                  </th>
                                  <th className="py-2.5 px-4">Stock Level</th>
                                  <th className="py-2.5 px-4 text-right">Value &amp; Rate</th>
                                  <th className="py-2.5 px-4">
                                    {calcMode === 'delta'
                                      ? 'Quick Add / Deduct (+ / -)'
                                      : 'Set Counted Stock (=)'}
                                  </th>
                                  <th className="py-2.5 px-4 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-100">
                                {items.map((item) => renderMaterialRow(item, category.id, false))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            /* ALL ITEMS FLAT LIST VIEW WITH BULK ADJUSTMENT */
            (() => {
              const flatSelected = selectedByCat.__flat__ || [];
              const isFlatBatchOpen =
                Boolean(batchOpenForCat.__flat__) || flatSelected.length > 0;
              const allFlatChecked =
                filteredMaterials.length > 0 &&
                filteredMaterials.every((i) => flatSelected.includes(i.id));

              return (
                <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
                  <div className="px-5 py-3.5 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-bold text-stone-800">
                      Showing {filteredMaterials.length} ingredient
                      {filteredMaterials.length === 1 ? '' : 's'}
                      {flatSelected.length > 0 && (
                        <span className="ml-2 text-orange-700 font-semibold">
                          &middot; {flatSelected.length} selected
                        </span>
                      )}
                    </div>
                    {filteredMaterials.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBatchOpenForCat((prev) => ({
                            ...prev,
                            __flat__: !Boolean(prev.__flat__),
                          }))
                        }
                        className={`px-3 py-1.5 border text-xs font-semibold rounded-xl transition whitespace-nowrap ${
                          isFlatBatchOpen
                            ? 'bg-stone-900 border-stone-900 text-white'
                            : 'bg-white hover:bg-stone-100 border-stone-300 text-stone-700'
                        }`}
                      >
                        {flatSelected.length > 0
                          ? `Bulk Adjust (${flatSelected.length})`
                          : isFlatBatchOpen
                          ? 'Hide Bulk Adjust'
                          : 'Bulk Adjust Filtered'}
                      </button>
                    )}
                  </div>

                  {isFlatBatchOpen &&
                    filteredMaterials.length > 0 &&
                    renderBulkAdjustmentPanel('__flat__', 'Filtered Items', filteredMaterials)}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-stone-50 text-stone-500 font-semibold border-b border-stone-200 text-[11px]">
                        <tr>
                          <th className="py-3 px-4">
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={allFlatChecked}
                                onChange={() =>
                                  toggleSelectAllInCat('__flat__', filteredMaterials)
                                }
                                aria-label="Select all filtered ingredients"
                                className="w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500"
                              />
                              <span>Ingredient &amp; Category</span>
                            </label>
                          </th>
                          <th className="py-3 px-4">Stock Level</th>
                          <th className="py-3 px-4 text-right">Value &amp; Rate</th>
                          <th className="py-3 px-4">
                            {calcMode === 'delta'
                              ? 'Quick Add / Deduct (+ / -)'
                              : 'Set Counted Stock (=)'}
                          </th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {filteredMaterials.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-stone-500 text-xs">
                              No raw materials match the current filters.
                            </td>
                          </tr>
                        ) : (
                          filteredMaterials.map((item) =>
                            renderMaterialRow(item, '__flat__', true)
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* 5. Tab 2: Manage Categories & Storage */}
      {activeSubTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                Inventory Categories &amp; Storage Zones
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Create, rename, or jump directly to update stock for any category.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddCategoryModal}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap shadow-xs"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Add Category</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => {
              const catItems = materials.filter((m) => m.category_id === cat.id);
              const catValPaise = catItems.reduce((acc, m) => acc + m.valuation_paise, 0);
              const lowCount = catItems.filter((m) => m.is_low_stock || m.is_out_of_stock).length;

              return (
                <div
                  key={cat.id}
                  className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-stone-900 text-sm">{cat.name}</h3>
                        <p className="text-xs text-stone-500 mt-0.5">
                          {cat.description || 'Raw ingredients group'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditCategoryModal(cat)}
                          title={`Edit ${cat.name}`}
                          className="p-1.5 text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(cat)}
                          title={`Delete ${cat.name}`}
                          className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                      <span className="tabular-nums font-semibold">
                        {catItems.length} {catItems.length === 1 ? 'Item' : 'Items'}
                      </span>
                      <span aria-hidden="true" className="text-stone-300">
                        &middot;
                      </span>
                      <span>{cat.default_storage || 'Main Kitchen Store'}</span>
                      {lowCount > 0 && (
                        <>
                          <span aria-hidden="true" className="text-stone-300">
                            &middot;
                          </span>
                          <span className="text-amber-700 font-bold tabular-nums">
                            {lowCount} Low
                          </span>
                        </>
                      )}
                    </div>

                    <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs">
                      <span className="text-stone-500">Category Value</span>
                      <span className="font-bold font-mono text-emerald-700 tabular-nums">
                        {formatPaise(catValPaise)}
                      </span>
                    </div>

                    {catItems.length > 0 && (
                      <div className="text-[11px] text-stone-500 truncate">
                        {catItems
                          .slice(0, 3)
                          .map((it) => it.name)
                          .join(' · ')}
                        {catItems.length > 3 ? ` · +${catItems.length - 3} more` : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => jumpToUpdateCategory(cat.id)}
                      className="flex-1 px-3 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-xl transition text-center whitespace-nowrap"
                    >
                      Update Stock in Category
                    </button>
                    {lowCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRestockLowInCategory(cat, catItems)}
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition whitespace-nowrap"
                      >
                        Restock Low
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. Tab 3: Units & Conversions */}
      {activeSubTab === 'units' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                <Scale className="w-4 h-4 text-orange-600" />
                <span>Standard Kitchen Units</span>
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                Keeps mass, volume, and count units separated cleanly to prevent recipe math errors.
              </p>
            </div>

            <div className="space-y-3">
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
                <div className="flex items-center justify-between text-xs font-bold text-blue-700 mb-2">
                  <span>MASS UNITS</span>
                  <span className="text-[11px] text-stone-500 font-normal">Base: Kilogram (kg)</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Kilogram (kg)</div>
                    <div className="text-[11px] text-stone-500">1.0 Base</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Gram (g)</div>
                    <div className="text-[11px] text-stone-500">0.001 kg</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Milligram (mg)</div>
                    <div className="text-[11px] text-stone-500">0.000001 kg</div>
                  </div>
                </div>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-700 mb-2">
                  <span>VOLUME UNITS</span>
                  <span className="text-[11px] text-stone-500 font-normal">Base: Litre (ltr)</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Litre (ltr)</div>
                    <div className="text-[11px] text-stone-500">1.0 Base</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Millilitre (ml)</div>
                    <div className="text-[11px] text-stone-500">0.001 Litre</div>
                  </div>
                </div>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
                <div className="flex items-center justify-between text-xs font-bold text-purple-700 mb-2">
                  <span>COUNT UNITS</span>
                  <span className="text-[11px] text-stone-500 font-normal">Base: Pieces (pcs)</span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Pieces (pcs)</div>
                    <div className="text-[11px] text-stone-500">1.0 Base</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Box (box)</div>
                    <div className="text-[11px] text-stone-500">10 pcs</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Packet (pkt)</div>
                    <div className="text-[11px] text-stone-500">1.0 Base</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-stone-200">
                    <div className="font-bold text-stone-900">Bottle (btl)</div>
                    <div className="text-[11px] text-stone-500">1.0 Base</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-emerald-600" />
                <span>Unit Conversion Calculator</span>
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                Quickly convert purchase packs to recipe or base kitchen units.
              </p>
            </div>

            <div className="space-y-4 bg-stone-50 p-4 rounded-xl border border-stone-200">
              <div>
                <label className="text-xs font-semibold text-stone-700">Quantity</label>
                <input
                  type="number"
                  step="0.001"
                  value={convQty}
                  onChange={(e) => setConvQty(e.target.value)}
                  className="w-full mt-1 px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-orange-500 font-mono tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-stone-700">From Unit</label>
                  <select
                    value={convFrom}
                    onChange={(e) => setConvFrom(e.target.value)}
                    className="w-full mt-1 px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-orange-500"
                  >
                    <optgroup label="Mass">
                      <option value="kg">Kilogram (kg)</option>
                      <option value="g">Gram (g)</option>
                      <option value="mg">Milligram (mg)</option>
                    </optgroup>
                    <optgroup label="Volume">
                      <option value="ltr">Litre (ltr)</option>
                      <option value="ml">Millilitre (ml)</option>
                    </optgroup>
                    <optgroup label="Count">
                      <option value="pcs">Pieces (pcs)</option>
                      <option value="box">Box (box)</option>
                      <option value="pkt">Packet (pkt)</option>
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-stone-700">To Unit</label>
                  <select
                    value={convTo}
                    onChange={(e) => setConvTo(e.target.value)}
                    className="w-full mt-1 px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-orange-500"
                  >
                    <optgroup label="Mass">
                      <option value="g">Gram (g)</option>
                      <option value="kg">Kilogram (kg)</option>
                      <option value="mg">Milligram (mg)</option>
                    </optgroup>
                    <optgroup label="Volume">
                      <option value="ml">Millilitre (ml)</option>
                      <option value="ltr">Litre (ltr)</option>
                    </optgroup>
                    <optgroup label="Count">
                      <option value="pcs">Pieces (pcs)</option>
                      <option value="box">Box (box)</option>
                      <option value="pkt">Packet (pkt)</option>
                    </optgroup>
                  </select>
                </div>
              </div>

              {convError ? (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{convError}</span>
                </div>
              ) : (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <div className="text-[11px] text-emerald-800 uppercase tracking-wider font-bold">
                    Converted Result
                  </div>
                  <div className="text-2xl font-black text-stone-900 mt-0.5 font-mono tabular-nums">
                    {convResult}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. Tab 4: Suppliers */}
      {activeSubTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {suppliers.map((sup) => (
            <div
              key={sup.id}
              className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-stone-900 text-sm">{sup.name}</h3>
                  <div className="text-xs text-stone-500 mt-0.5 flex items-center gap-2">
                    <span>{sup.contact_person}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{sup.phone}</span>
                  </div>
                </div>
                <span className="text-xs text-purple-700 font-semibold">{sup.category}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-stone-100">
                <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200/80">
                  <div className="text-[10px] text-stone-500">GSTIN</div>
                  <div className="font-mono text-stone-900 text-xs font-semibold mt-0.5">
                    {sup.gstin || 'Unregistered'}
                  </div>
                </div>
                <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200/80">
                  <div className="text-[10px] text-stone-500">Payment Terms</div>
                  <div className="text-stone-900 text-xs font-semibold mt-0.5">
                    {sup.payment_terms} ({sup.credit_period_days} Days Credit)
                  </div>
                </div>
              </div>

              <div className="text-xs text-stone-600 pt-1 flex items-center justify-between">
                <span>
                  Contracted Ingredients: <strong>{sup.contracted_count || 1} mapped</strong>
                </span>
                <span className="text-emerald-700 font-semibold">Active Vendor</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 8. Tab 5: Stock Movement Ledger */}
      {activeSubTab === 'adjustments' && (
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-5 border-b border-stone-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-stone-900">Stock Movements &amp; Audit History</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Log of every stock addition, deduction, wastage entry, and physical count update.
              </p>
            </div>
            <span className="text-xs text-stone-500 font-mono tabular-nums">
              {adjustments.length} entries
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-stone-50 text-stone-500 text-[11px] font-semibold border-b border-stone-200">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Ingredient</th>
                  <th className="py-3 px-4">Movement Type</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4 text-right">Before &rarr; After</th>
                  <th className="py-3 px-4">Reason / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {adjustments.map((adj) => (
                  <tr key={adj.id} className="hover:bg-stone-50 transition">
                    <td className="py-3 px-4 font-mono text-stone-500 text-[11px] tabular-nums whitespace-nowrap">
                      {new Date(adj.created_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 font-bold text-stone-900">{adj.item_name}</td>
                    <td className="py-3 px-4">
                      {adj.adjustment_type === 'STOCK_IN' ? (
                        <span className="text-xs font-semibold text-emerald-700">Stock In</span>
                      ) : adj.adjustment_type === 'WASTAGE' ? (
                        <span className="text-xs font-semibold text-red-700">Wastage</span>
                      ) : adj.adjustment_type === 'STOCK_OUT' ? (
                        <span className="text-xs font-semibold text-amber-700">Stock Out</span>
                      ) : (
                        <span className="text-xs font-semibold text-blue-700">Stock Count</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-bold font-mono tabular-nums whitespace-nowrap">
                      {adj.adjustment_type === 'STOCK_IN'
                        ? '+'
                        : adj.stock_after < adj.stock_before
                        ? '-'
                        : '+'}
                      {adj.quantity} {adj.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-stone-600 text-xs tabular-nums whitespace-nowrap">
                      {adj.stock_before} &rarr;{' '}
                      <strong className="text-stone-900">
                        {adj.stock_after} {adj.unit}
                      </strong>
                    </td>
                    <td className="py-3 px-4 text-stone-600 text-xs">{adj.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4B. Tab 2: Purchase Bills Checklist & Grand Total Tally */}
      {activeSubTab === 'bills' && (
        <div className="space-y-6">
          {/* Bill Checklist Builder Card */}
          <form
            onSubmit={handleSaveBillChecklist}
            className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs"
          >
            {/* Card Header + Entry Mode Toggle */}
            <div className="p-5 border-b border-stone-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-stone-50">
              <div>
                <h2 className="text-base font-extrabold text-stone-900 flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-orange-600" />
                  <span>New Purchase Bill Checklist &amp; Tally</span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Tick inbuilt inventory items or add manual items, enter quantity &amp; price, and tally the grand total with your vendor bill.
                </p>
              </div>

              <div className="flex items-center bg-stone-200/70 border border-stone-300/70 rounded-xl p-1 text-xs shrink-0 self-start lg:self-auto">
                <button
                  type="button"
                  onClick={() => setBillEntryMode('automatic')}
                  className={`px-3.5 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                    billEntryMode === 'automatic'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Inbuilt Items + Manual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBillEntryMode('manual');
                    if (billManualRows.length === 0) handleAddManualBillRow();
                  }}
                  className={`px-3.5 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
                    billEntryMode === 'manual'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Manual Bill Only
                </button>
              </div>
            </div>

            {/* Bill Metadata Inputs */}
            <div className="p-5 border-b border-stone-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-stone-600 font-semibold mb-1">Bill / Invoice No. *</label>
                <input
                  type="text"
                  required
                  value={billNumber}
                  onChange={(e) => setBillNumber(e.target.value)}
                  placeholder="e.g. BILL-2026-103"
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl font-mono font-semibold text-stone-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-semibold mb-1">Bill Date *</label>
                <input
                  type="date"
                  required
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl font-mono text-stone-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-semibold mb-1">Supplier / Vendor</label>
                <select
                  value={billSupplier}
                  onChange={(e) => setBillSupplier(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="Local Market / Cash Purchase">Local Market / Cash Purchase</option>
                  <option value="__custom__">+ Other / Custom Supplier</option>
                </select>
                {billSupplier === '__custom__' && (
                  <input
                    type="text"
                    value={billCustomSupplier}
                    onChange={(e) => setBillCustomSupplier(e.target.value)}
                    placeholder="Enter custom supplier name"
                    className="w-full mt-2 px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  />
                )}
              </div>

              <div>
                <label className="block text-stone-600 font-semibold mb-1">Payment Status</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBillPaymentStatus('paid')}
                    className={`py-2 rounded-xl font-semibold border transition ${
                      billPaymentStatus === 'paid'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Paid
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillPaymentStatus('unpaid')}
                    className={`py-2 rounded-xl font-semibold border transition ${
                      billPaymentStatus === 'unpaid'
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Unpaid Credit
                  </button>
                </div>
              </div>
            </div>

            {/* Checklist Filter & Quick Action Bar */}
            <div className="px-5 py-3 bg-stone-50/70 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              {billEntryMode === 'automatic' ? (
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={billSearchQuery}
                      onChange={(e) => setBillSearchQuery(e.target.value)}
                      placeholder="Filter inbuilt items..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  <select
                    value={billCatFilter}
                    onChange={(e) => setBillCatFilter(e.target.value)}
                    aria-label="Filter bill checklist by category"
                    className="bg-white border border-stone-300 text-stone-700 text-xs font-medium rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-orange-500"
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setBillShowOnlyChecked((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl font-semibold border transition whitespace-nowrap ${
                      billShowOnlyChecked
                        ? 'bg-stone-900 border-stone-900 text-white'
                        : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Only Ticked ({billCalculation.inbuiltCount})
                  </button>
                </div>
              ) : (
                <div className="text-xs font-semibold text-stone-600">
                  Manual Bill Items — add any custom items, units, quantities, and rates below.
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap">
                {billEntryMode === 'automatic' && (
                  <button
                    type="button"
                    onClick={handleTickLowStockInBill}
                    className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-xl font-semibold transition whitespace-nowrap"
                  >
                    Tick Low Stock Items
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAddManualBillRow}
                  className="px-3 py-1.5 bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 rounded-xl font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Manual Item</span>
                </button>
              </div>
            </div>

            {/* Bill Items Checklist Table (5 crisp columns, zero overflow) */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-stone-50 text-stone-500 font-semibold border-b border-stone-200 text-[11px]">
                  <tr>
                    <th className="py-2.5 px-4">Tick &amp; Item</th>
                    <th className="py-2.5 px-4">Quantity</th>
                    <th className="py-2.5 px-4">Unit Price (₹)</th>
                    <th className="py-2.5 px-4 text-right">Line Total (₹)</th>
                    <th className="py-2.5 px-4 text-right">Inventory Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {/* Manual Bill Rows */}
                  {billManualRows.map((row, idx) => {
                    const qtyNum = parseFloat(row.qtyStr || '0');
                    const priceNum = parseFloat(row.priceRupeesStr || '0');
                    const validQty = !isNaN(qtyNum) && qtyNum > 0 ? qtyNum : 0;
                    const validPrice = !isNaN(priceNum) && priceNum >= 0 ? priceNum : 0;
                    const linePaise = row.checked ? Math.round(validQty * validPrice * 100) : 0;

                    return (
                      <tr
                        key={row.id}
                        className={row.checked ? 'bg-orange-50/60' : 'hover:bg-stone-50'}
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={row.checked}
                              onChange={(e) =>
                                handleUpdateManualBillRow(row.id, { checked: e.target.checked })
                              }
                              aria-label={`Include manual item ${idx + 1}`}
                              className="mt-2 w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500 shrink-0"
                            />
                            <div className="space-y-1 flex-1 min-w-[160px]">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={row.name}
                                  onChange={(e) =>
                                    handleUpdateManualBillRow(row.id, {
                                      name: e.target.value,
                                      checked: e.target.value.trim() !== '',
                                    })
                                  }
                                  placeholder="Manual item name (e.g. Ice Block / Gas)"
                                  className="w-full px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-xs font-semibold text-stone-900 focus:outline-none focus:border-orange-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRemoveManualBillRow(row.id)}
                                  title="Remove manual item"
                                  className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg transition shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="text-[11px] text-stone-500">Manual Bill Entry</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={row.qtyStr}
                              onChange={(e) =>
                                handleUpdateManualBillRow(row.id, { qtyStr: e.target.value })
                              }
                              placeholder="Qty"
                              className="w-20 px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-right font-mono font-bold text-stone-900 tabular-nums focus:outline-none focus:border-orange-500"
                            />
                            <select
                              value={row.unit}
                              onChange={(e) =>
                                handleUpdateManualBillRow(row.id, { unit: e.target.value })
                              }
                              className="px-2 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-700 focus:outline-none focus:border-orange-500"
                            >
                              <option value="kg">kg</option>
                              <option value="g">g</option>
                              <option value="ltr">ltr</option>
                              <option value="ml">ml</option>
                              <option value="pcs">pcs</option>
                              <option value="pkt">pkt</option>
                              <option value="box">box</option>
                            </select>
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <span className="text-stone-500 font-mono">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.priceRupeesStr}
                              onChange={(e) =>
                                handleUpdateManualBillRow(row.id, {
                                  priceRupeesStr: e.target.value,
                                })
                              }
                              placeholder="0.00"
                              className="w-24 px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-right font-mono font-bold text-stone-900 tabular-nums focus:outline-none focus:border-orange-500"
                            />
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <div className="font-extrabold text-sm font-mono tabular-nums text-stone-900">
                            {formatPaise(linePaise)}
                          </div>
                          {validQty > 0 && validPrice > 0 && (
                            <div className="text-[11px] text-stone-500 font-mono tabular-nums mt-0.5">
                              {validQty} × ₹{validPrice}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 align-top text-right whitespace-nowrap text-[11px] text-stone-500">
                          Bill expense only
                        </td>
                      </tr>
                    );
                  })}

                  {/* Inbuilt Inventory Items (Automatic Mode) */}
                  {billEntryMode === 'automatic' &&
                    filteredBillMaterials.map((item) => {
                      const isChecked = Boolean(billInbuiltChecked[item.id]);
                      const qtyVal = billInbuiltQty[item.id] ?? '';
                      const defaultPrice = String(roundQty(item.avg_purchase_cost_paise / 100));
                      const priceVal =
                        billInbuiltPrice[item.id] !== undefined
                          ? billInbuiltPrice[item.id]
                          : defaultPrice;

                      const parsedQty = parseFloat(qtyVal || '0');
                      const validQty = !isNaN(parsedQty) && parsedQty > 0 ? roundQty(parsedQty) : 0;
                      const parsedPrice = parseFloat(priceVal || '0');
                      const validPrice =
                        !isNaN(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;
                      const lineTotalPaise = isChecked
                        ? Math.round(validQty * Math.round(validPrice * 100))
                        : 0;
                      const projectedStock = roundQty(item.current_stock + (isChecked ? validQty : 0));

                      return (
                        <tr
                          key={item.id}
                          className={`transition ${
                            isChecked ? 'bg-orange-50/70' : 'hover:bg-stone-50'
                          }`}
                        >
                          <td className="py-3 px-4 align-top">
                            <label className="flex items-start gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleBillInbuiltItem(item)}
                                className="mt-0.5 w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-stone-900 text-xs sm:text-sm leading-snug">
                                  {item.name}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-stone-500">
                                  <span className="font-mono whitespace-nowrap">{item.sku}</span>
                                  <span aria-hidden="true">&middot;</span>
                                  <span className="whitespace-nowrap">
                                    {item.category_name || 'General'}
                                  </span>
                                  <span aria-hidden="true">&middot;</span>
                                  <span className="font-mono tabular-nums whitespace-nowrap">
                                    In stock: {item.current_stock} {item.base_unit}
                                  </span>
                                  {(item.is_low_stock || item.is_out_of_stock) && (
                                    <>
                                      <span aria-hidden="true">&middot;</span>
                                      <span className="font-semibold text-amber-700 whitespace-nowrap">
                                        Low Stock
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </label>
                          </td>

                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleStepBillInbuiltQty(item, -1)}
                                className="px-2 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-lg text-xs font-mono font-bold transition"
                              >
                                -1
                              </button>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                placeholder="0"
                                value={qtyVal}
                                onChange={(e) => handleBillInbuiltQtyChange(item, e.target.value)}
                                aria-label={`Bill quantity for ${item.name}`}
                                className="w-20 px-2 py-1.5 bg-white border border-stone-300 focus:border-orange-500 rounded-lg text-right font-mono font-bold text-stone-900 tabular-nums focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleStepBillInbuiltQty(item, 1)}
                                className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-mono font-bold transition"
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStepBillInbuiltQty(item, 5)}
                                className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-mono font-bold transition"
                              >
                                +5
                              </button>
                              <span className="ml-1 text-[11px] text-stone-500 font-medium">
                                {item.base_unit}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <span className="text-stone-500 font-mono">₹</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={priceVal}
                                onChange={(e) =>
                                  setBillInbuiltPrice((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                aria-label={`Unit price for ${item.name}`}
                                className="w-24 px-2.5 py-1.5 bg-white border border-stone-300 focus:border-orange-500 rounded-lg text-right font-mono font-bold text-stone-900 tabular-nums focus:outline-none"
                              />
                              <span className="text-[11px] text-stone-400">/{item.base_unit}</span>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                            <div
                              className={`font-extrabold text-sm font-mono tabular-nums ${
                                isChecked && lineTotalPaise > 0
                                  ? 'text-stone-900'
                                  : 'text-stone-400'
                              }`}
                            >
                              {isChecked ? formatPaise(lineTotalPaise) : '—'}
                            </div>
                            {isChecked && validQty > 0 && (
                              <div className="text-[11px] text-stone-500 font-mono tabular-nums mt-0.5">
                                {validQty} × ₹{validPrice}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                            {isChecked && validQty > 0 ? (
                              billAutoSyncStock ? (
                                <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                                  {item.current_stock} &rarr; {projectedStock} {item.base_unit}
                                </span>
                              ) : (
                                <span className="text-[11px] text-stone-500">Bill record only</span>
                              )
                            ) : (
                              <span className="text-[11px] text-stone-400">Not ticked</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}

                  {billEntryMode === 'automatic' &&
                    filteredBillMaterials.length === 0 &&
                    billManualRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-stone-500 text-xs">
                          No items match your checklist filter. Click &ldquo;Add Manual Item&rdquo; or clear the filter.
                        </td>
                      </tr>
                    )}

                  {billEntryMode === 'manual' && billManualRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-stone-500 text-xs">
                        Click &ldquo;+ Add Manual Item&rdquo; above to add items to this bill.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Grand Total & Tally Summary Footer */}
            <div className="p-5 bg-stone-50 border-t border-stone-200 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Bill Extras, Notes & Stock Sync Option */}
              <div className="lg:col-span-6 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-stone-600 font-semibold mb-1">
                      GST / Delivery / Extra (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={billExtraChargesRupees}
                      onChange={(e) => setBillExtraChargesRupees(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl font-mono font-bold text-stone-900 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-stone-600 font-semibold mb-1">
                      Bill Discount (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={billDiscountRupees}
                      onChange={(e) => setBillDiscountRupees(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl font-mono font-bold text-stone-900 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-stone-600 font-semibold mb-1">Bill Notes</label>
                  <input
                    type="text"
                    value={billNotes}
                    onChange={(e) => setBillNotes(e.target.value)}
                    placeholder="Optional notes (e.g. verified by kitchen manager)"
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  />
                </div>

                <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={billAutoSyncStock}
                    onChange={(e) => setBillAutoSyncStock(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500"
                  />
                  <span className="text-xs font-semibold text-stone-800">
                    Automatically add ticked inbuilt items to Inventory Stock &amp; update cost
                  </span>
                </label>
              </div>

              {/* Right: Live Grand Total & Vendor Bill Tally Box */}
              <div className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 border-b border-stone-100 pb-2.5">
                  <span>
                    Checked Items:{' '}
                    <strong className="text-stone-900 font-mono tabular-nums">
                      {billCalculation.totalItems}
                    </strong>
                  </span>
                  <span>
                    Total Quantity:{' '}
                    <strong className="text-stone-900 font-mono tabular-nums">
                      {billCalculation.totalQuantity.toLocaleString('en-IN')}
                    </strong>
                    {billCalculation.unitSummary && (
                      <span className="text-stone-400 ml-1 font-mono">
                        ({billCalculation.unitSummary})
                      </span>
                    )}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-stone-600">
                    <span>Items Subtotal</span>
                    <span className="font-mono font-semibold text-stone-900 tabular-nums">
                      {formatPaise(billCalculation.subtotalPaise)}
                    </span>
                  </div>
                  {billCalculation.extraChargesPaise > 0 && (
                    <div className="flex items-center justify-between text-stone-600">
                      <span>+ Extra Charges / GST</span>
                      <span className="font-mono font-semibold text-stone-900 tabular-nums">
                        +{formatPaise(billCalculation.extraChargesPaise)}
                      </span>
                    </div>
                  )}
                  {billCalculation.discountPaise > 0 && (
                    <div className="flex items-center justify-between text-emerald-700">
                      <span>- Discount</span>
                      <span className="font-mono font-semibold tabular-nums">
                        -{formatPaise(billCalculation.discountPaise)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                    <span className="text-sm font-extrabold text-stone-900">Grand Total</span>
                    <span className="text-xl font-black text-stone-900 font-mono tabular-nums">
                      {formatPaise(billCalculation.grandTotalPaise)}
                    </span>
                  </div>
                </div>

                {/* Vendor Paper Bill Tally Input */}
                <div className="pt-2 border-t border-stone-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-stone-700">
                      Vendor Paper Bill Total (₹) for Tally
                    </label>
                    {billCalculation.grandTotalPaise > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBillPaperTotalRupees(
                            (billCalculation.grandTotalPaise / 100).toFixed(2)
                          )
                        }
                        className="text-[11px] font-semibold text-orange-600 hover:text-orange-700"
                      >
                        Match Calculated
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={billPaperTotalRupees}
                    onChange={(e) => setBillPaperTotalRupees(e.target.value)}
                    placeholder="Type amount on printed bill to verify tally"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-bold text-sm text-stone-900 focus:outline-none focus:border-orange-500"
                  />

                  {/* Tally Status Readout */}
                  {billCalculation.tallyStatus === 'matched' ? (
                    <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Tally Matched (₹0 difference)</span>
                    </div>
                  ) : billCalculation.tallyStatus === 'mismatch' ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-900">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        Tally Difference:
                      </span>
                      <span className="font-mono tabular-nums">
                        {billCalculation.tallyDiffPaise > 0 ? '+' : '-'}
                        {formatPaise(Math.abs(billCalculation.tallyDiffPaise))}{' '}
                        {billCalculation.tallyDiffPaise > 0 ? '(Calc Higher)' : '(Bill Higher)'}
                      </span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-stone-500">
                      Optional: enter the vendor&rsquo;s paper bill total above to check tally accuracy.
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleClearBillDraft}
                    className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold transition"
                  >
                    Clear Checklist
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-semibold shadow-xs transition inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {billAutoSyncStock && billCalculation.inbuiltCount > 0
                        ? 'Save Bill & Update Stock'
                        : 'Save Bill Tally'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* Saved Purchase Bills Checklist & Tally History */}
          <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Saved Purchase Bills &amp; Tally Register
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Review saved bills, verify paper-bill tallies, mark credit bills paid, or export tally CSV.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-stone-600 font-mono tabular-nums">
                <span>
                  Total Spend:{' '}
                  <strong className="text-stone-900">
                    {formatPaise(bills.reduce((acc, b) => acc + b.grand_total_paise, 0))}
                  </strong>
                </span>
                <span>
                  Unpaid:{' '}
                  <strong className="text-amber-700">
                    {bills.filter((b) => b.payment_status === 'unpaid').length}
                  </strong>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-stone-50 text-stone-500 text-[11px] font-semibold border-b border-stone-200">
                  <tr>
                    <th className="py-3 px-4">Bill &amp; Vendor</th>
                    <th className="py-3 px-4">Items &amp; Total Qty</th>
                    <th className="py-3 px-4 text-right">Grand Total &amp; Tally</th>
                    <th className="py-3 px-4">Payment &amp; Stock</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {bills.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-stone-500 text-xs">
                        No purchase bills recorded yet. Use the checklist above to log your first bill.
                      </td>
                    </tr>
                  ) : (
                    bills.map((bill) => (
                      <tr key={bill.id} className="hover:bg-stone-50 transition">
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-bold text-stone-900 font-mono">{bill.bill_number}</div>
                          <div className="text-xs text-stone-600 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                            <span className="font-medium">{bill.supplier_name}</span>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-mono text-stone-500">{bill.bill_date}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="font-semibold text-stone-900 font-mono tabular-nums">
                            {bill.total_items} {bill.total_items === 1 ? 'item' : 'items'} &middot;{' '}
                            {bill.total_quantity.toLocaleString('en-IN')} qty
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5 capitalize">
                            {bill.entry_mode === 'automatic'
                              ? 'Inbuilt items'
                              : bill.entry_mode === 'manual'
                              ? 'Manual bill'
                              : 'Inbuilt + Manual'}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <div className="font-extrabold text-stone-900 text-sm font-mono tabular-nums">
                            {formatPaise(bill.grand_total_paise)}
                          </div>
                          <div className="text-[11px] mt-0.5">
                            {bill.tally_status === 'matched' ? (
                              <span className="font-semibold text-emerald-700">Tally Matched</span>
                            ) : bill.tally_status === 'mismatch' ? (
                              <span className="font-semibold text-amber-700 font-mono">
                                Diff {bill.tally_diff_paise > 0 ? '+' : '-'}
                                {formatPaise(Math.abs(bill.tally_diff_paise))}
                              </span>
                            ) : (
                              <span className="text-stone-400">No paper bill entered</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`font-semibold ${
                                bill.payment_status === 'paid'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {bill.payment_status === 'paid' ? 'Paid' : 'Unpaid Credit'}
                            </span>
                            <span className="text-[11px] text-stone-500">
                              {bill.stock_updated ? 'Stock Added' : 'Bill Record Only'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingBill(bill)}
                              className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-lg font-semibold inline-flex items-center gap-1 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBillPayment(bill)}
                              className={`px-2.5 py-1.5 border rounded-lg font-semibold transition ${
                                bill.payment_status === 'unpaid'
                                  ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                                  : 'bg-white hover:bg-stone-100 border-stone-200 text-stone-600'
                              }`}
                            >
                              {bill.payment_status === 'unpaid' ? 'Mark Paid' : 'Mark Unpaid'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadBillCsv(bill)}
                              title="Download Tally CSV"
                              className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 border border-stone-200 rounded-lg transition"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteBill(bill)}
                              title="Delete Bill"
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 border border-stone-200 rounded-lg transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Dish Recipes (BOM) & KOT Auto-Calculation Engine */}
      {activeSubTab === 'recipes_kot' && (
        <InventoryKotRecipesPanel
          restaurantId={restaurantId}
          materials={materials}
          menuItems={menuItems}
          orders={orders}
          onToast={showToast}
          onInventoryMutated={() => {
            void fetchInventoryItemsBackend(restaurantId)
              .then((backendItems) => {
                if (!Array.isArray(backendItems) || backendItems.length === 0) return;
                setMaterials((prev) => {
                  const existingMap = new Map(prev.map((m) => [m.id, m]));
                  const merged = backendItems.map((bi) => {
                    const ex = existingMap.get(bi.id);
                    const cur = Number(bi.current_stock ?? 0);
                    const min = Number(bi.min_stock ?? ex?.min_stock ?? 0);
                    const avg = Number(
                      bi.avg_purchase_cost_paise ?? ex?.avg_purchase_cost_paise ?? 0
                    );
                    return {
                      id: bi.id,
                      restaurant_id: bi.restaurant_id,
                      name: bi.name,
                      sku: bi.sku,
                      category_id: bi.category_id,
                      category_name: ex?.category_name || 'Kitchen Stock',
                      base_unit: bi.base_unit,
                      purchase_unit: bi.purchase_unit || bi.base_unit,
                      consumption_unit: bi.consumption_unit || bi.base_unit,
                      current_stock: cur,
                      available_stock: cur,
                      min_stock: min,
                      reorder_level: Number(bi.reorder_level ?? ex?.reorder_level ?? min * 2),
                      max_stock: ex?.max_stock ?? Math.max(min * 5, 40),
                      avg_purchase_cost_paise: avg,
                      valuation_paise: Number(bi.total_stock_value_paise ?? Math.round(cur * avg)),
                      storage_location: ex?.storage_location || 'Main Kitchen Store',
                      supplier_name: ex?.supplier_name || 'Metro Cash & Carry',
                      is_low_stock: Boolean(bi.is_low_stock),
                      is_out_of_stock: Boolean(bi.is_out_of_stock),
                      is_perishable: ex?.is_perishable ?? true,
                    } as RawMaterialItem;
                  });
                  localStorage.setItem(`vsw_inv_materials_${restaurantId}`, JSON.stringify(merged));
                  return merged;
                });
              })
              .catch(() => {});
            onMenuItemsSynced?.();
          }}
        />
      )}

      {/* MODAL 1: Receive / Deduct / Wastage Voucher with Live Calculation */}
      {isAdjustModalOpen && selectedMaterialForAdjust && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base">
                  Update Stock: {selectedMaterialForAdjust.name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5 font-mono tabular-nums">
                  Current Stock: {selectedMaterialForAdjust.current_stock}{' '}
                  {selectedMaterialForAdjust.base_unit} &middot; Rate{' '}
                  {formatPaise(selectedMaterialForAdjust.avg_purchase_cost_paise)}/
                  {selectedMaterialForAdjust.base_unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStockAdjustment} className="space-y-4 text-xs">
              <div>
                <label className="block text-stone-700 font-semibold mb-1.5">Action Type</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('STOCK_IN')}
                    className={`py-2 rounded-xl font-bold border transition text-center ${
                      adjustType === 'STOCK_IN'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    + Add Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('STOCK_OUT')}
                    className={`py-2 rounded-xl font-bold border transition text-center ${
                      adjustType === 'STOCK_OUT'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    - Use Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('WASTAGE')}
                    className={`py-2 rounded-xl font-bold border transition text-center ${
                      adjustType === 'WASTAGE'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    Wastage
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-stone-700 font-semibold mb-1">
                  Quantity ({selectedMaterialForAdjust.base_unit})
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder={`Enter qty in ${selectedMaterialForAdjust.base_unit}`}
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono focus:outline-none focus:border-orange-500"
                />
              </div>

              {adjustType === 'STOCK_IN' && (
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Purchase Rate (₹ per {selectedMaterialForAdjust.base_unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Rate in ₹"
                    value={adjustCostRupees}
                    onChange={(e) => setAdjustCostRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono focus:outline-none focus:border-orange-500"
                  />
                </div>
              )}

              {/* Clear Live Calculation Box */}
              {voucherPreview && voucherPreview.validQty > 0 && (
                <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl space-y-1">
                  <div className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                    Stock Calculation Preview
                  </div>
                  <div className="text-sm font-bold text-stone-900 font-mono tabular-nums">
                    {voucherPreview.curr} {adjustType === 'STOCK_IN' ? '+' : '-'}{' '}
                    {voucherPreview.validQty} = {voucherPreview.nextStock}{' '}
                    {selectedMaterialForAdjust.base_unit}
                  </div>
                  <div className="text-xs text-stone-600 font-mono tabular-nums">
                    New Total Value:{' '}
                    <strong className="text-emerald-700">
                      {formatPaise(voucherPreview.nextVal)}
                    </strong>{' '}
                    ({voucherPreview.valDiff >= 0 ? '+' : '-'}
                    {formatPaise(Math.abs(voucherPreview.valDiff))})
                  </div>
                </div>
              )}

              <div>
                <label className="block text-stone-700 font-semibold mb-1">Reason / Notes</label>
                <input
                  type="text"
                  placeholder="e.g. Fresh morning delivery / spoiled batch"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsAdjustModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-semibold shadow-xs"
                >
                  Save Stock Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Add New Raw Material Modal */}
      {isAddMaterialModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-lg p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base">Add Raw Material</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Register a new ingredient under its inventory category.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddMaterialModalOpen(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRawMaterial} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Ingredient Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Kasuri Methi"
                    value={newMatName}
                    onChange={(e) => setNewMatName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">SKU Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. RAW-SP-METHI"
                    value={newMatSku}
                    onChange={(e) => setNewMatSku(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono uppercase focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Category</label>
                  <select
                    value={newMatCat}
                    onChange={(e) => setNewMatCat(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Storage Zone</label>
                  <select
                    value={newMatStorage}
                    onChange={(e) => setNewMatStorage(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  >
                    {STORAGE_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 space-y-2">
                <div className="text-[11px] font-bold text-stone-700 uppercase tracking-wider">
                  Measurement Units
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-stone-600">Base Unit</label>
                    <select
                      value={newMatBaseUnit}
                      onChange={(e) => setNewMatBaseUnit(e.target.value)}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-900"
                    >
                      <option value="kg">kg (Mass)</option>
                      <option value="ltr">ltr (Volume)</option>
                      <option value="pcs">pcs (Count)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-stone-600">Purchase Unit</label>
                    <select
                      value={newMatPurUnit}
                      onChange={(e) => setNewMatPurUnit(e.target.value)}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-900"
                    >
                      <option value="kg">kg</option>
                      <option value="bag">bag</option>
                      <option value="box">box</option>
                      <option value="pkt">pkt</option>
                      <option value="tin">tin</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-stone-600">Recipe Unit</label>
                    <select
                      value={newMatConsUnit}
                      onChange={(e) => setNewMatConsUnit(e.target.value)}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-900"
                    >
                      <option value="g">g (Grams)</option>
                      <option value="ml">ml (Millilitres)</option>
                      <option value="pcs">pcs (Pieces)</option>
                      <option value="kg">kg</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Opening Stock</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newMatOpeningStock}
                    onChange={(e) => setNewMatOpeningStock(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Min Stock</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newMatMinStock}
                    onChange={(e) => setNewMatMinStock(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Unit Cost (₹)</label>
                  <input
                    type="number"
                    step="1"
                    value={newMatCostRupees}
                    onChange={(e) => setNewMatCostRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsAddMaterialModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-semibold shadow-xs"
                >
                  Save Ingredient
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Edit Raw Material Details (Category, Rate ₹, Min Stock, Storage) */}
      {editingMaterial && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base">
                  Edit Details: {editingMaterial.name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Update category, unit cost, minimum alert threshold, or storage location.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMaterial(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterialDetails} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Ingredient Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editMatName}
                    onChange={(e) => setEditMatName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">SKU Code *</label>
                  <input
                    type="text"
                    required
                    value={editMatSku}
                    onChange={(e) => setEditMatSku(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono uppercase focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Category</label>
                  <select
                    value={editMatCat}
                    onChange={(e) => setEditMatCat(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Storage Zone</label>
                  <select
                    value={editMatStorage}
                    onChange={(e) => setEditMatStorage(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                  >
                    {STORAGE_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Min Stock ({editingMaterial.base_unit})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={editMatMinStock}
                    onChange={(e) => setEditMatMinStock(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Reorder ({editingMaterial.base_unit})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={editMatReorderLevel}
                    onChange={(e) => setEditMatReorderLevel(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Unit Cost (₹/{editingMaterial.base_unit})
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={editMatCostRupees}
                    onChange={(e) => setEditMatCostRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setEditingMaterial(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-semibold shadow-xs"
                >
                  Save Details
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Create / Edit Category Modal */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base">
                  {editingCategory
                    ? `Edit Category: ${editingCategory.name}`
                    : 'Create Inventory Category'}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Group raw materials by kitchen section or storage area.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
              <div>
                <label className="block text-stone-700 font-semibold mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder="e.g. Beverages & Syrups"
                  value={catNameInput}
                  onChange={(e) => setCatNameInput(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-stone-700 font-semibold mb-1">Description</label>
                <input
                  type="text"
                  maxLength={250}
                  placeholder="e.g. Cold drinks, mocktail syrups, coffee beans"
                  value={catDescInput}
                  onChange={(e) => setCatDescInput(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-stone-700 font-semibold mb-1">
                  Default Storage Zone
                </label>
                <select
                  value={catStorageInput}
                  onChange={(e) => setCatStorageInput(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-orange-500"
                >
                  {STORAGE_ZONES.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-semibold shadow-xs"
                >
                  {editingCategory ? 'Update Category' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: View Bill Checklist & Tally Details */}
      {viewingBill && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-2xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base font-mono">
                  {viewingBill.bill_number} &middot; {viewingBill.supplier_name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Date: {viewingBill.bill_date} &middot;{' '}
                  {viewingBill.payment_status === 'paid' ? 'Paid' : 'Unpaid Credit'} &middot;{' '}
                  {viewingBill.stock_updated ? 'Inventory Stock Updated' : 'Bill Record Only'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-x-auto border border-stone-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-stone-50 text-stone-500 font-semibold border-b border-stone-200 text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Item</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Unit Price (₹)</th>
                    <th className="py-2.5 px-3 text-right">Line Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {viewingBill.items.map((line) => (
                    <tr key={line.id}>
                      <td className="py-2.5 px-3 font-semibold text-stone-900">{line.name}</td>
                      <td className="py-2.5 px-3 text-stone-500 capitalize">{line.source}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {line.quantity} {line.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatPaise(line.unit_price_paise)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold font-mono tabular-nums text-stone-900">
                        {formatPaise(line.line_total_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Total Checked Items &amp; Qty</span>
                <span className="font-mono font-semibold text-stone-900 tabular-nums">
                  {viewingBill.total_items} items &middot; {viewingBill.total_quantity} qty
                </span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Items Subtotal</span>
                <span className="font-mono font-semibold text-stone-900 tabular-nums">
                  {formatPaise(viewingBill.subtotal_paise)}
                </span>
              </div>
              {viewingBill.extra_charges_paise > 0 && (
                <div className="flex justify-between text-stone-600">
                  <span>Extra Charges / GST</span>
                  <span className="font-mono tabular-nums">
                    +{formatPaise(viewingBill.extra_charges_paise)}
                  </span>
                </div>
              )}
              {viewingBill.discount_paise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">
                    -{formatPaise(viewingBill.discount_paise)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-stone-200 text-sm font-extrabold text-stone-900">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">
                  {formatPaise(viewingBill.grand_total_paise)}
                </span>
              </div>
              <div className="flex justify-between text-stone-600 pt-1">
                <span>Vendor Paper Bill Total</span>
                <span className="font-mono font-semibold tabular-nums">
                  {viewingBill.tally_status === 'unchecked'
                    ? 'Not entered'
                    : formatPaise(viewingBill.paper_bill_total_paise)}
                </span>
              </div>
              {viewingBill.tally_status !== 'unchecked' && (
                <div className="flex justify-between font-bold">
                  <span>Tally Status</span>
                  <span
                    className={
                      viewingBill.tally_status === 'matched'
                        ? 'text-emerald-700'
                        : 'text-amber-700 font-mono'
                    }
                  >
                    {viewingBill.tally_status === 'matched'
                      ? 'Matched (₹0 diff)'
                      : `Mismatch (${viewingBill.tally_diff_paise > 0 ? '+' : '-'}${formatPaise(
                          Math.abs(viewingBill.tally_diff_paise)
                        )})`}
                  </span>
                </div>
              )}
              {viewingBill.notes && (
                <div className="pt-1 text-stone-500">Notes: {viewingBill.notes}</div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={() => handleDownloadBillCsv(viewingBill)}
                className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Download Tally CSV</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleBillPayment(viewingBill)}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold"
                >
                  {viewingBill.payment_status === 'unpaid' ? 'Mark Paid' : 'Mark Unpaid'}
                </button>
                <button
                  type="button"
                  onClick={() => setViewingBill(null)}
                  className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
