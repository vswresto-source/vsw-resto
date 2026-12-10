import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChefHat,
  Flame,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  TrendingUp,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { MenuItem, Order } from '../../types';
import { formatISTTime, formatPaise } from '../../lib/currency';
import {
  DishRecipeRecord,
  KotInventoryConfig,
  KotInventorySummary,
  consumeOrderInventoryBackend,
  deleteRecipeBackend,
  fetchKotInventorySummaryBackend,
  reverseOrderInventoryBackend,
  saveRecipeBackend,
  updateKotInventoryConfigBackend,
} from '../../lib/api';

export interface InventoryMaterialLite {
  id: string;
  name: string;
  sku: string;
  base_unit: string;
  consumption_unit: string;
  current_stock: number;
  min_stock: number;
  avg_purchase_cost_paise: number;
  is_low_stock: boolean;
  is_out_of_stock: boolean;
}

interface InventoryKotRecipesPanelProps {
  restaurantId: string;
  materials: InventoryMaterialLite[];
  menuItems?: MenuItem[];
  orders?: Order[];
  onInventoryMutated?: () => void;
  onToast: (msg: string) => void;
}

interface DraftIngredientRow {
  material_id: string;
  quantity: string;
  unit: string;
}

function convertToBaseQty(qty: number, fromUnit: string, baseUnit: string): number {
  const f = (fromUnit || 'kg').toLowerCase();
  const b = (baseUnit || 'kg').toLowerCase();
  if (f === b) return qty;
  if (f === 'g' && b === 'kg') return qty / 1000;
  if (f === 'mg' && b === 'kg') return qty / 1000000;
  if (f === 'kg' && b === 'g') return qty * 1000;
  if (f === 'ml' && b === 'ltr') return qty / 1000;
  if (f === 'ltr' && b === 'ml') return qty * 1000;
  if (f === 'box' && b === 'pcs') return qty * 10;
  if (f === 'pcs' && b === 'box') return qty / 10;
  return qty;
}

export const InventoryKotRecipesPanel: React.FC<InventoryKotRecipesPanelProps> = ({
  restaurantId,
  materials,
  menuItems = [],
  orders = [],
  onInventoryMutated,
  onToast,
}) => {
  const [summary, setSummary] = useState<KotInventorySummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [searchDish, setSearchDish] = useState('');
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [expandedLedgerOrderId, setExpandedLedgerOrderId] = useState<string | null>(null);

  // Recipe Modal State
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [recipeName, setRecipeName] = useState('');
  const [yieldPortions, setYieldPortions] = useState('1');
  const [prepLossPercent, setPrepLossPercent] = useState('2');
  const [draftIngredients, setDraftIngredients] = useState<DraftIngredientRow[]>([]);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [deletingDishId, setDeletingDishId] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const data = await fetchKotInventorySummaryBackend(restaurantId);
      setSummary(data);
    } catch {
      // Keep local/cached UI gracefully if backend summary is temporarily unreachable
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, orders.length, materials.length]);

  const config: KotInventoryConfig = summary?.config ?? {
    restaurant_id: restaurantId,
    kot_auto_deduct_inventory: true,
    kot_deduction_stage: 'on_accept',
    auto_86_on_stockout: true,
  };

  const recipesByMenuId = useMemo(() => {
    const map = new Map<string, DishRecipeRecord>();
    (summary?.recipe_analytics || []).forEach((r) => {
      map.set(r.menu_item_id, r);
    });
    return map;
  }, [summary?.recipe_analytics]);

  const filteredMenuItems = useMemo(() => {
    const q = searchDish.trim().toLowerCase();
    const list =
      menuItems.length > 0
        ? menuItems
        : (summary?.recipe_analytics || []).map(
            (r) =>
              ({
                id: r.menu_item_id,
                restaurantId: r.restaurant_id,
                categoryId: '',
                name: r.dish_name || r.name,
                description: '',
                pricePaise: r.selling_price_paise,
                isVeg: true,
                isAvailable: r.stock_status !== 'out_of_stock',
                createdAt: '',
              }) as MenuItem
          );
    return list
      .filter((item) => !q || item.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const hasA = recipesByMenuId.has(a.id) ? 0 : 1;
        const hasB = recipesByMenuId.has(b.id) ? 0 : 1;
        if (hasA !== hasB) return hasA - hasB;
        return a.name.localeCompare(b.name);
      });
  }, [menuItems, summary?.recipe_analytics, searchDish, recipesByMenuId]);

  const activeOrders = useMemo(
    () => orders.filter((o) => ['pending', 'accepted', 'preparing'].includes(o.status)),
    [orders]
  );

  const consumedOrderIdsSet = useMemo(
    () => new Set(summary?.consumed_order_ids || []),
    [summary?.consumed_order_ids]
  );

  const unsyncedActiveOrders = useMemo(
    () =>
      activeOrders.filter((o) => {
        if (consumedOrderIdsSet.has(o.id)) return false;
        return o.items.some((it) => recipesByMenuId.has(it.menuItemId));
      }),
    [activeOrders, consumedOrderIdsSet, recipesByMenuId]
  );

  const avgFoodCostPct = useMemo(() => {
    const list = (summary?.recipe_analytics || []).filter((r) => r.selling_price_paise > 0);
    if (list.length === 0) return 0;
    const sum = list.reduce((acc, r) => acc + r.food_cost_percent, 0);
    return Math.round((sum / list.length) * 10) / 10;
  }, [summary?.recipe_analytics]);

  const handleToggleConfig = async (patch: Partial<KotInventoryConfig>) => {
    setSavingConfig(true);
    try {
      const updated = await updateKotInventoryConfigBackend({
        restaurant_id: restaurantId,
        kot_auto_deduct_inventory:
          patch.kot_auto_deduct_inventory ?? config.kot_auto_deduct_inventory,
        kot_deduction_stage:
          (patch.kot_deduction_stage as 'on_accept' | 'on_create') ??
          (config.kot_deduction_stage as 'on_accept' | 'on_create'),
        auto_86_on_stockout: patch.auto_86_on_stockout ?? config.auto_86_on_stockout,
      });
      setSummary((prev) => (prev ? { ...prev, config: updated } : prev));
      onToast('KOT ↔ Inventory automation settings saved.');
    } catch (err: any) {
      onToast(err?.message || 'Unable to update KOT automation settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const openRecipeEditor = (dish: MenuItem) => {
    const existing = recipesByMenuId.get(dish.id);
    setEditingDish(dish);
    setRecipeName(existing?.name || `${dish.name} BOM`);
    setYieldPortions(String(existing?.yield_portions ?? 1));
    setPrepLossPercent(String(existing?.prep_loss_percent ?? 2));
    if (existing && existing.ingredients.length > 0) {
      setDraftIngredients(
        existing.ingredients.map((ing) => ({
          material_id: ing.material_id,
          quantity: String(ing.quantity),
          unit: ing.unit || ing.base_unit,
        }))
      );
    } else {
      const firstMat = materials[0];
      setDraftIngredients(
        firstMat
          ? [
              {
                material_id: firstMat.id,
                quantity: firstMat.base_unit === 'kg' ? '150' : '1',
                unit: firstMat.consumption_unit || firstMat.base_unit,
              },
            ]
          : []
      );
    }
  };

  const liveDraftPreview = useMemo(() => {
    const yPortions = Math.max(0.01, parseFloat(yieldPortions) || 1);
    const lossPct = Math.min(99, Math.max(0, parseFloat(prepLossPercent) || 0));
    let batchCostPaise = 0;
    let maxPortions: number | null = null;
    let limitingName = '';

    const matMap = new Map(materials.map((m) => [m.id, m]));

    draftIngredients.forEach((row) => {
      const mat = matMap.get(row.material_id);
      const qty = parseFloat(row.quantity) || 0;
      if (!mat || qty <= 0) return;

      const qtyInBase = convertToBaseQty(qty, row.unit, mat.base_unit);
      const qtyPerPortionBase = qtyInBase / yPortions;
      batchCostPaise += Math.round(qtyInBase * mat.avg_purchase_cost_paise);

      if (qtyPerPortionBase > 0) {
        const possible = Math.floor((mat.current_stock + 1e-9) / qtyPerPortionBase);
        if (maxPortions === null || possible < maxPortions) {
          maxPortions = possible;
          limitingName = mat.name;
        }
      }
    });

    const lossMultiplier = lossPct > 0 ? 1 / (1 - lossPct / 100) : 1;
    const portionCostPaise = Math.round((batchCostPaise * lossMultiplier) / yPortions);
    const sellingPaise = editingDish?.pricePaise || 0;
    const grossProfitPaise = sellingPaise > 0 ? sellingPaise - portionCostPaise : 0;
    const foodCostPct =
      sellingPaise > 0 ? Math.round((portionCostPaise / sellingPaise) * 1000) / 10 : 0;
    const marginPct =
      sellingPaise > 0 ? Math.round((grossProfitPaise / sellingPaise) * 1000) / 10 : 0;

    return {
      portionCostPaise,
      sellingPaise,
      grossProfitPaise,
      foodCostPct,
      marginPct,
      maxPortions: Math.max(0, maxPortions ?? 0),
      limitingName,
    };
  }, [draftIngredients, materials, yieldPortions, prepLossPercent, editingDish]);

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDish) return;

    const validLines = draftIngredients
      .map((row) => ({
        material_id: row.material_id,
        quantity: parseFloat(row.quantity),
        unit: row.unit,
      }))
      .filter((row) => row.material_id && !isNaN(row.quantity) && row.quantity > 0);

    if (validLines.length === 0) {
      onToast('Add at least one valid ingredient with quantity above 0.');
      return;
    }

    setSavingRecipe(true);
    try {
      await saveRecipeBackend(editingDish.id, {
        restaurant_id: restaurantId,
        name: recipeName.trim() || `${editingDish.name} BOM`,
        yield_portions: Math.max(0.1, parseFloat(yieldPortions) || 1),
        prep_loss_percent: Math.min(99, Math.max(0, parseFloat(prepLossPercent) || 0)),
        is_active: true,
        ingredients: validLines,
      });
      onToast(`Saved BOM recipe for ${editingDish.name}. KOT auto-deduction is active!`);
      setEditingDish(null);
      await loadSummary();
      onInventoryMutated?.();
    } catch (err: any) {
      onToast(err?.message || 'Failed to save dish recipe.');
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleDeleteRecipe = async (dishId: string, dishName: string) => {
    setDeletingDishId(dishId);
    try {
      await deleteRecipeBackend(dishId, restaurantId);
      onToast(`Removed recipe BOM for ${dishName}.`);
      await loadSummary();
      onInventoryMutated?.();
    } catch (err: any) {
      onToast(err?.message || 'Failed to delete recipe.');
    } finally {
      setDeletingDishId(null);
    }
  };

  const handleManualDeductKot = async (order: Order) => {
    setProcessingOrderId(order.id);
    try {
      const res = await consumeOrderInventoryBackend({
        restaurant_id: restaurantId,
        order_id: order.id,
        order_number: order.orderNumber,
        table_number: order.tableNumber,
        order_items: order.items.map((it) => ({
          menu_item_id: it.menuItemId,
          name: it.name,
          quantity: it.quantity,
        })),
      });
      onToast(
        res.already_consumed
          ? `${order.orderNumber} was already deducted.`
          : `Deducted ${res.deductions?.length || 0} ingredients (${formatPaise(
              res.total_cogs_paise || 0
            )} COGS) for ${order.orderNumber}.`
      );
      await loadSummary();
      onInventoryMutated?.();
    } catch (err: any) {
      onToast(err?.message || 'Unable to deduct KOT stock.');
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleReverseKot = async (orderId: string, orderNumber: string) => {
    setProcessingOrderId(orderId);
    try {
      await reverseOrderInventoryBackend({
        restaurant_id: restaurantId,
        order_id: orderId,
        reason: `Manual KOT stock reversal from Inventory 360 (${orderNumber})`,
      });
      onToast(`Restored raw material stock for ${orderNumber}.`);
      await loadSummary();
      onInventoryMutated?.();
    } catch (err: any) {
      onToast(err?.message || 'Unable to reverse KOT consumption.');
    } finally {
      setProcessingOrderId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. KOT <-> Inventory Automation Control Banner */}
      <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ChefHat className="w-5 h-5 text-orange-600" />
              <h3 className="text-sm sm:text-base font-bold text-stone-900">
                KOT ↔ Inventory Auto-Calculation Engine
              </h3>
            </div>
            <p className="text-xs text-stone-500">
              Automatically deducts raw materials from kitchen stock per KOT, computes live Food
              Cost (COGS) &amp; Gross Margin, Auto-86s out-of-stock menu items, and reverses stock
              on cancellations.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="self-start lg:self-auto px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Live Calculations</span>
          </button>
        </div>

        {/* Automation Controls + Summary KPIs */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-stone-900">Auto-Deduct on KOT</div>
              <div className="text-[11px] text-stone-500">
                Idempotent stock deduction per order
              </div>
            </div>
            <button
              type="button"
              disabled={savingConfig}
              onClick={() =>
                void handleToggleConfig({
                  kot_auto_deduct_inventory: !config.kot_auto_deduct_inventory,
                })
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                config.kot_auto_deduct_inventory
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-200 text-stone-700'
              }`}
            >
              {config.kot_auto_deduct_inventory ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-stone-900">Deduction Trigger</div>
              <div className="text-[11px] text-stone-500">When stock reduces</div>
            </div>
            <select
              disabled={savingConfig}
              value={config.kot_deduction_stage || 'on_accept'}
              onChange={(e) =>
                void handleToggleConfig({
                  kot_deduction_stage: e.target.value as 'on_accept' | 'on_create',
                })
              }
              className="px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-xs font-semibold text-stone-900 focus:outline-none focus:border-orange-500"
            >
              <option value="on_accept">On Kitchen Accept</option>
              <option value="on_create">On Order Create</option>
            </select>
          </div>

          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-stone-900">Auto-86 Menu Sync</div>
              <div className="text-[11px] text-stone-500">
                Hide dish when ingredient runs out
              </div>
            </div>
            <button
              type="button"
              disabled={savingConfig}
              onClick={() =>
                void handleToggleConfig({
                  auto_86_on_stockout: !config.auto_86_on_stockout,
                })
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                config.auto_86_on_stockout
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-200 text-stone-700'
              }`}
            >
              {config.auto_86_on_stockout ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="bg-orange-50/70 border border-orange-200 rounded-xl p-3 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold text-orange-800 uppercase tracking-wider">
                KOT Deducted COGS
              </div>
              <div className="text-base font-extrabold text-stone-900 font-mono tabular-nums mt-0.5">
                {formatPaise(summary?.total_kot_cogs_paise ?? 0)}
              </div>
            </div>
            <div className="text-right text-[11px] text-stone-600">
              <div className="font-bold text-stone-900">{recipesByMenuId.size} BOMs</div>
              <div>Avg {avgFoodCostPct}% Cost</div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Active KOT Ingredient Forecast */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3.5 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-orange-600" />
            <h4 className="font-bold text-stone-900 text-sm">
              Active KOT Ingredient Demand Forecast ({summary?.active_kot_count ?? activeOrders.length}{' '}
              Active Tickets)
            </h4>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-stone-600 font-mono">
              Est. KOT COGS:{' '}
              <strong className="text-stone-900">
                {formatPaise(summary?.active_kot_cogs_paise ?? 0)}
              </strong>
            </span>
            {(summary?.shortage_count ?? 0) > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                {summary?.shortage_count} Ingredient Shortage
              </span>
            )}
          </div>
        </div>

        {!summary || summary.active_kot_requirements.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            No active KOT tickets currently require linked recipe ingredients. When customers or
            waiters place KOTs, live raw material requirements and stock sufficiency appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                <tr>
                  <th className="py-2.5 px-4">Raw Ingredient</th>
                  <th className="py-2.5 px-4 text-right">Needed for KOTs</th>
                  <th className="py-2.5 px-4 text-right">Current Stock</th>
                  <th className="py-2.5 px-4 text-right">After KOTs</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Active Dishes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {summary.active_kot_requirements.map((req) => (
                  <tr key={req.material_id} className="hover:bg-stone-50">
                    <td className="py-2.5 px-4 font-semibold text-stone-900">
                      {req.material_name}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-orange-700">
                      {req.required_qty} {req.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-stone-700">
                      {req.current_stock} {req.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-stone-900">
                      {req.shortfall_qty > 0 ? (
                        <span className="text-red-600">-{req.shortfall_qty} short</span>
                      ) : (
                        `${req.projected_remaining} ${req.unit}`
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {req.status === 'SHORTAGE' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[11px]">
                          <ShieldAlert className="w-3 h-3" />
                          Shortage
                        </span>
                      ) : req.status === 'LOW' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                          <AlertTriangle className="w-3 h-3" />
                          Low After KOT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                          <CheckCircle2 className="w-3 h-3" />
                          Sufficient
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-stone-600">{req.dishes.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Unsynced Active KOTs Warning (if orders existed before recipe linking or offline) */}
      {unsyncedActiveOrders.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <strong className="block font-bold">
              {unsyncedActiveOrders.length} Active KOT(s) pending raw material deduction
            </strong>
            <span>
              Orders in kitchen queue have linked recipes and haven&apos;t been deducted yet (e.g.,
              still in Pending status before Accept).
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unsyncedActiveOrders.slice(0, 3).map((ord) => (
              <button
                key={ord.id}
                type="button"
                disabled={processingOrderId === ord.id}
                onClick={() => void handleManualDeductKot(ord)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-xs transition disabled:opacity-50"
              >
                {processingOrderId === ord.id
                  ? 'Deducting...'
                  : `Deduct KOT #${ord.orderNumber}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. Dish Recipe (BOM) Builder & Food Cost Analytics */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3.5 bg-stone-50 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-orange-600" />
              <span>Dish Recipes (BOM) &amp; Live Food Cost Calculator</span>
            </h4>
            <p className="text-[11px] text-stone-500">
              Link menu dishes to raw materials so every KOT automatically calculates exact ingredient
              usage, COGS, margin, and remaining buildable portions.
            </p>
          </div>
          <input
            type="text"
            value={searchDish}
            onChange={(e) => setSearchDish(e.target.value)}
            placeholder="Filter menu dishes..."
            className="px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-orange-500"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="py-2.5 px-4">Menu Dish</th>
                <th className="py-2.5 px-4 text-right">Menu Price</th>
                <th className="py-2.5 px-4 text-right">Recipe COGS</th>
                <th className="py-2.5 px-4 text-right">Gross Profit &amp; Margin</th>
                <th className="py-2.5 px-4">Max Buildable from Stock</th>
                <th className="py-2.5 px-4 text-right">BOM Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredMenuItems.map((dish) => {
                const recipe = recipesByMenuId.get(dish.id);
                return (
                  <tr key={dish.id} className="hover:bg-stone-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-stone-900 flex items-center gap-2">
                        <span>{dish.name}</span>
                        {!dish.isAvailable && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-extrabold">
                            86&apos;D / OUT
                          </span>
                        )}
                      </div>
                      {recipe ? (
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          {recipe.ingredients
                            .map((ing) => `${ing.material_name} (${ing.quantity}${ing.unit})`)
                            .join(' • ')}
                        </div>
                      ) : (
                        <div className="text-[11px] text-stone-400 italic mt-0.5">
                          No BOM recipe linked — KOT won&apos;t deduct raw stock
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-stone-900">
                      {formatPaise(dish.pricePaise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {recipe ? (
                        <div>
                          <span className="font-bold text-stone-900">
                            {formatPaise(recipe.theoretical_cost_paise)}
                          </span>
                          <div className="text-[10px] text-stone-500">
                            {recipe.food_cost_percent}% food cost
                          </div>
                        </div>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {recipe ? (
                        <div>
                          <span className="font-bold text-emerald-700">
                            {formatPaise(recipe.gross_profit_paise)}
                          </span>
                          <div className="text-[10px] text-emerald-600">
                            {recipe.margin_percent}% margin
                          </div>
                        </div>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {recipe ? (
                        <div className="space-y-0.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              recipe.max_portions_possible <= 0
                                ? 'bg-red-100 text-red-700'
                                : recipe.max_portions_possible <= 5
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {recipe.max_portions_possible} portions left
                          </span>
                          {recipe.limiting_material_name && (
                            <div className="text-[10px] text-stone-500">
                              Bottleneck: {recipe.limiting_material_name}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-stone-400">Unlinked</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRecipeEditor(dish)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                            recipe
                              ? 'bg-stone-100 hover:bg-stone-200 text-stone-800'
                              : 'bg-orange-600 hover:bg-orange-700 text-white'
                          }`}
                        >
                          {recipe ? 'Edit BOM' : '+ Link Recipe'}
                        </button>
                        {recipe && (
                          <button
                            type="button"
                            disabled={deletingDishId === dish.id}
                            onClick={() => void handleDeleteRecipe(dish.id, dish.name)}
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-stone-200 transition"
                            title="Remove Recipe BOM"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. KOT Consumption & Reversal Ledger */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-stone-700" />
            <h4 className="font-bold text-stone-900 text-sm">
              KOT Auto-Deduction &amp; Cancellation Reversal Ledger ({summary?.kot_ledger?.length ?? 0})
            </h4>
          </div>
          <span className="text-[11px] text-stone-500">
            Strictly idempotent per KOT order ID
          </span>
        </div>

        {!summary || summary.kot_ledger.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            No automated KOT inventory deductions recorded yet. Accept or create an order containing
            a linked dish recipe to see live stock deductions and reversals here.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {summary.kot_ledger.map((entry) => {
              const expanded = expandedLedgerOrderId === entry.order_id;
              return (
                <div key={entry.order_id} className="p-3.5 hover:bg-stone-50 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          entry.status === 'CONSUMED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-700'
                        }`}
                      >
                        {entry.status}
                      </span>
                      <span className="font-bold text-stone-900">{entry.order_number}</span>
                      {entry.table_number && (
                        <span className="text-stone-500">Table {entry.table_number}</span>
                      )}
                      <span className="text-stone-400">
                        {formatISTTime(entry.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-stone-900">
                        COGS: {formatPaise(entry.total_cogs_paise)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLedgerOrderId(expanded ? null : entry.order_id)
                        }
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-semibold"
                      >
                        {expanded
                          ? 'Hide Lines'
                          : `${entry.deductions.length} Ingredients`}
                      </button>
                      {entry.status === 'CONSUMED' && (
                        <button
                          type="button"
                          disabled={processingOrderId === entry.order_id}
                          onClick={() =>
                            void handleReverseKot(entry.order_id, entry.order_number)
                          }
                          className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reverse</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {entry.reversal_reason && (
                    <div className="mt-1.5 text-[11px] text-amber-700">
                      Reversed: {entry.reversal_reason}
                    </div>
                  )}

                  {expanded && (
                    <div className="mt-2.5 bg-stone-50 border border-stone-200 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {entry.deductions.map((d, idx) => (
                        <div
                          key={`${d.material_id}_${idx}`}
                          className="bg-white border border-stone-200 rounded-lg p-2 flex items-center justify-between text-[11px]"
                        >
                          <div>
                            <div className="font-bold text-stone-900">{d.material_name}</div>
                            <div className="text-stone-500">
                              {d.stock_before} → {d.stock_remaining} {d.unit}
                            </div>
                          </div>
                          <div className="text-right font-mono">
                            <div className="font-bold text-orange-700">
                              -{d.quantity_deducted} {d.unit}
                            </div>
                            <div className="text-stone-500">{formatPaise(d.cost_paise)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Recipe BOM Editor Modal with Live Auto-Calculations */}
      {editingDish && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base">
                  Recipe BOM: {editingDish.name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Menu Selling Price: {formatPaise(editingDish.pricePaise)} &middot; Define
                  raw ingredients consumed per portion.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDish(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRecipe} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Recipe Title</label>
                  <input
                    type="text"
                    value={recipeName}
                    onChange={(e) => setRecipeName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Batch Yield (Portions)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={yieldPortions}
                    onChange={(e) => setYieldPortions(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Prep / Trim Loss (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="95"
                    value={prepLossPercent}
                    onChange={(e) => setPrepLossPercent(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-stone-900 font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-800">Raw Material Ingredients</span>
                  <button
                    type="button"
                    onClick={() => {
                      const fallback = materials[0];
                      if (!fallback) return;
                      setDraftIngredients((prev) => [
                        ...prev,
                        {
                          material_id: fallback.id,
                          quantity: fallback.base_unit === 'kg' ? '100' : '1',
                          unit: fallback.consumption_unit || fallback.base_unit,
                        },
                      ]);
                    }}
                    className="px-2.5 py-1 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-lg font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Ingredient</span>
                  </button>
                </div>

                {draftIngredients.map((row, idx) => {
                  const selectedMat = materials.find((m) => m.id === row.material_id);
                  const baseUnit = selectedMat?.base_unit || 'kg';
                  const unitOptions =
                    baseUnit === 'kg'
                      ? ['g', 'kg', 'mg']
                      : baseUnit === 'ltr'
                      ? ['ml', 'ltr']
                      : ['pcs', 'box'];

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-stone-50 border border-stone-200 rounded-xl p-2"
                    >
                      <div className="col-span-6">
                        <select
                          value={row.material_id}
                          onChange={(e) => {
                            const nextMat = materials.find((m) => m.id === e.target.value);
                            setDraftIngredients((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      material_id: e.target.value,
                                      unit:
                                        nextMat?.consumption_unit || nextMat?.base_unit || 'kg',
                                    }
                                  : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-900"
                        >
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.current_stock} {m.base_unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={row.quantity}
                          onChange={(e) =>
                            setDraftIngredients((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, quantity: e.target.value } : item
                              )
                            )
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-xs font-mono text-stone-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <select
                          value={row.unit}
                          onChange={(e) =>
                            setDraftIngredients((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, unit: e.target.value } : item
                              )
                            )
                          }
                          className="w-full px-2 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-900"
                        >
                          {unitOptions.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftIngredients((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-stone-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Instant Live Auto-Calculation Box */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[10px] uppercase font-bold text-emerald-800 flex items-center gap-1">
                    <Calculator className="w-3 h-3" />
                    <span>Auto COGS / Portion</span>
                  </div>
                  <div className="text-sm font-extrabold text-stone-900 font-mono mt-0.5">
                    {formatPaise(liveDraftPreview.portionCostPaise)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-emerald-800 flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    <span>Gross Profit</span>
                  </div>
                  <div className="text-sm font-extrabold text-emerald-700 font-mono mt-0.5">
                    {formatPaise(liveDraftPreview.grossProfitPaise)} ({liveDraftPreview.marginPct}%)
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-emerald-800">
                    Food Cost %
                  </div>
                  <div className="text-sm font-extrabold text-stone-900 font-mono mt-0.5">
                    {liveDraftPreview.foodCostPct}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-emerald-800">
                    Can Make Now
                  </div>
                  <div className="text-sm font-extrabold text-stone-900 font-mono mt-0.5">
                    {liveDraftPreview.maxPortions} portions
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setEditingDish(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecipe}
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-semibold shadow-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingRecipe ? 'Saving BOM...' : 'Save Recipe BOM'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
