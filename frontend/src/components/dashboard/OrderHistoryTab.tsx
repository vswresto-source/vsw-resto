import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  Calendar,
  Receipt,
  Download,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Printer,
  X,
  CreditCard,
  Banknote,
  Coins,
  FileSpreadsheet,
} from 'lucide-react';
import { Order, Restaurant } from '../../types';

interface OrderHistoryTabProps {
  orders: Order[];
  restaurant: Restaurant;
}

export const OrderHistoryTab: React.FC<OrderHistoryTabProps> = ({ orders, restaurant }) => {
  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRangePreset, setDateRangePreset] = useState<
    'all' | 'today' | 'yesterday' | 'last7' | 'last30' | 'custom'
  >('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'served' | 'cancelled' | 'rejected'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'phonepe_upi_paid' | 'counter_collected' | 'counter_unpaid'>('all');
  const [viewMode, setViewMode] = useState<'dense_table' | 'cards'>('dense_table');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Receipt Modal State
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<Order | null>(null);

  // 1. Filter out only completed / served, cancelled, or rejected orders
  const historicalOrders = useMemo(() => {
    return orders.filter((o) =>
      ['served', 'completed', 'cancelled', 'rejected'].includes(o.status)
    );
  }, [orders]);

  // 2. Apply search and filtering
  const filteredOrders = useMemo(() => {
    return historicalOrders.filter((order) => {
      // Status filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'served' && order.status !== 'served') return false;
        if (statusFilter === 'cancelled' && order.status !== 'cancelled') return false;
        if (statusFilter === 'rejected' && order.status !== 'rejected') return false;
      }

      // Payment filter
      if (paymentFilter !== 'all' && order.paymentStatus !== paymentFilter) {
        return false;
      }

      // Date Range Filter
      const orderDate = new Date(order.createdAt);
      const now = new Date();

      if (dateRangePreset === 'today') {
        const isToday =
          orderDate.getDate() === now.getDate() &&
          orderDate.getMonth() === now.getMonth() &&
          orderDate.getFullYear() === now.getFullYear();
        if (!isToday) return false;
      } else if (dateRangePreset === 'yesterday') {
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        const isYesterday =
          orderDate.getDate() === yesterday.getDate() &&
          orderDate.getMonth() === yesterday.getMonth() &&
          orderDate.getFullYear() === yesterday.getFullYear();
        if (!isYesterday) return false;
      } else if (dateRangePreset === 'last7') {
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        if (orderDate < sevenDaysAgo) return false;
      } else if (dateRangePreset === 'last30') {
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        if (orderDate < thirtyDaysAgo) return false;
      } else if (dateRangePreset === 'custom') {
        if (customStartDate) {
          const start = new Date(customStartDate);
          start.setHours(0, 0, 0, 0);
          if (orderDate < start) return false;
        }
        if (customEndDate) {
          const end = new Date(customEndDate);
          end.setHours(23, 59, 59, 999);
          if (orderDate > end) return false;
        }
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesNumber = order.orderNumber.toLowerCase().includes(q);
        const matchesTable = (order.tableNumber || '').toLowerCase().includes(q);
        const matchesCustomer = (order.customerName || '').toLowerCase().includes(q);
        const matchesPhone = (order.customerPhone || '').includes(q);
        const matchesWaiter = (order.assignedWaiterName || '').toLowerCase().includes(q);
        const matchesItems = order.items.some((item) => item.name.toLowerCase().includes(q));

        if (
          !matchesNumber &&
          !matchesTable &&
          !matchesCustomer &&
          !matchesPhone &&
          !matchesWaiter &&
          !matchesItems
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    historicalOrders,
    statusFilter,
    paymentFilter,
    dateRangePreset,
    customStartDate,
    customEndDate,
    searchQuery,
  ]);

  // Financial KPI calculations in integer paise
  const stats = useMemo(() => {
    let completedCount = 0;
    let cancelledCount = 0;
    let totalGrossPaise = 0;
    let totalPhonePePaise = 0;
    let totalCashPaise = 0;
    let totalGstPaise = 0;
    let totalCoinsRedeemed = 0;

    filteredOrders.forEach((o) => {
      if (['served', 'completed'].includes(o.status)) {
        completedCount++;
        totalGrossPaise += o.totalPaise;
        totalGstPaise += o.gstPaise;
        totalCoinsRedeemed += o.coinsRedeemed || 0;

        if (o.paymentStatus === 'phonepe_upi_paid' || o.paymentMethod === 'phonepe_upi') {
          totalPhonePePaise += o.totalPaise;
        } else if (o.paymentStatus === 'counter_collected') {
          totalCashPaise += o.totalPaise;
        }
      } else {
        cancelledCount++;
      }
    });

    return {
      totalCount: filteredOrders.length,
      completedCount,
      cancelledCount,
      totalGrossRupees: (totalGrossPaise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      phonePeRupees: (totalPhonePePaise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      }),
      cashRupees: (totalCashPaise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      }),
      gstRupees: (totalGstPaise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      }),
      totalCoinsRedeemed,
    };
  }, [filteredOrders]);

  const resetFilters = () => {
    setSearchQuery('');
    setDateRangePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setStatusFilter('all');
    setPaymentFilter('all');
  };

  const isFiltered =
    searchQuery !== '' ||
    dateRangePreset !== 'all' ||
    statusFilter !== 'all' ||
    paymentFilter !== 'all';

  // Format date helper for IST (Asia/Kolkata)
  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(d);
    } catch {
      return isoString;
    }
  };

  // CSV Export handler
  const handleExportCSV = () => {
    const headers = [
      'Order ID',
      'Order Date (IST)',
      'Table',
      'Customer Name',
      'Customer Phone',
      'Assigned Waiter',
      'Status',
      'Payment Status',
      'Payment Method',
      'Items Count',
      'Subtotal (INR)',
      'GST (INR)',
      'Discount Coins',
      'Total (INR)',
    ];

    const rows = filteredOrders.map((o) => [
      `"${o.orderNumber}"`,
      `"${formatDateTime(o.createdAt)}"`,
      `"${o.tableNumber}"`,
      `"${o.customerName || 'Walk-in'}"`,
      `"${o.customerPhone || 'N/A'}"`,
      `"${o.assignedWaiterName || 'Unassigned'}"`,
      `"${o.status}"`,
      `"${o.paymentStatus}"`,
      `"${o.paymentMethod || 'N/A'}"`,
      o.itemCount,
      (o.subtotalPaise / 100).toFixed(2),
      (o.gstPaise / 100).toFixed(2),
      o.coinsRedeemed || 0,
      (o.totalPaise / 100).toFixed(2),
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `vsw_order_history_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* 1. Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Receipt className="w-6 h-6 text-orange-600" />
            <h2 className="text-xl font-bold text-stone-900 tracking-tight">Order History &amp; Audits</h2>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            Complete record of settled dining orders, cancelled tickets, and GST tax billing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Export CSV */}
          <button
            onClick={handleExportCSV}
            disabled={filteredOrders.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 transition disabled:opacity-50 disabled:cursor-not-allowed"
            title="Download Excel/CSV report"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {/* View mode toggle */}
          <div className="flex items-center bg-stone-100 p-1 rounded-xl text-xs font-medium text-stone-600">
            <button
              onClick={() => setViewMode('dense_table')}
              className={`px-3 py-1.5 rounded-lg transition ${
                viewMode === 'dense_table'
                  ? 'bg-white text-stone-900 font-semibold shadow-xs'
                  : 'hover:text-stone-900'
              }`}
            >
              Dense Table
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1.5 rounded-lg transition ${
                viewMode === 'cards'
                  ? 'bg-white text-stone-900 font-semibold shadow-xs'
                  : 'hover:text-stone-900'
              }`}
            >
              Cards
            </button>
          </div>
        </div>
      </div>

      {/* 2. Key Metrics Ribbon */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wider">Gross Settled Revenue</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-stone-900">₹{stats.totalGrossRupees}</span>
            <span className="text-[10px] text-emerald-600 font-semibold">({stats.completedCount} orders)</span>
          </div>
          <p className="text-[10px] text-stone-400 mt-0.5">Includes ₹{stats.gstRupees} GST</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wider">PhonePe UPI Paid</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-indigo-700">₹{stats.phonePeRupees}</span>
            <Smartphone className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-[10px] text-indigo-600/80 mt-0.5">Online verified settlement</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wider">Counter Cash Collected</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-emerald-700">₹{stats.cashRupees}</span>
            <Banknote className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-[10px] text-emerald-600/80 mt-0.5">Direct cash in register</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wider">Cancelled / Void Tickets</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-rose-600">{stats.cancelledCount}</span>
            <span className="text-[10px] text-stone-400">tickets</span>
          </div>
          <p className="text-[10px] text-stone-400 mt-0.5">Rejected or customer cancelled</p>
        </div>
      </div>

      {/* 3. Filter Bar & Search */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search */}
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by Order #, phone, customer, or dish..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter */}
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-stone-800 font-medium"
            >
              <option value="all">All Statuses (Completed &amp; Cancelled)</option>
              <option value="served">Completed / Served Only</option>
              <option value="cancelled">Cancelled by Customer</option>
              <option value="rejected">Rejected by Kitchen</option>
            </select>
          </div>

          {/* Payment Filter */}
          <div className="md:col-span-3">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-stone-800 font-medium"
            >
              <option value="all">All Payment Statuses</option>
              <option value="phonepe_upi_paid">PhonePe UPI Paid</option>
              <option value="counter_collected">Counter Cash Collected</option>
              <option value="counter_unpaid">Unpaid / Void</option>
            </select>
          </div>

          {/* Reset button */}
          <div className="md:col-span-2 flex items-center justify-end">
            {isFiltered && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition w-full md:w-auto justify-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </div>

        {/* Date Presets Ribbon */}
        <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>Date:</span>
          </span>

          {(
            [
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'last7', label: 'Last 7 Days' },
              { id: 'last30', label: 'Last 30 Days' },
              { id: 'custom', label: 'Custom Range' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              onClick={() => setDateRangePreset(preset.id)}
              className={`px-3 py-1 rounded-lg transition font-medium text-xs ${
                dateRangePreset === preset.id
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {preset.label}
            </button>
          ))}

          {/* Custom Date Pickers */}
          {dateRangePreset === 'custom' && (
            <div className="flex items-center gap-2 ml-auto w-full sm:w-auto mt-2 sm:mt-0">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none focus:ring-1 focus:ring-orange-500"
              />
              <span className="text-stone-400 text-xs">to</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-stone-200 bg-white focus:outline-none focus:ring-1 focus:ring-orange-500"
              />
            </div>
          )}
        </div>
      </div>

      {/* 4. Filtered Orders Content */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-12 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-stone-100 flex items-center justify-center mx-auto text-stone-400 mb-3">
            <Receipt className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-stone-900">No historical orders match the filters</h3>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Try choosing a different date range or clearing the payment status filter.
          </p>
          {isFiltered && (
            <button
              onClick={resetFilters}
              className="mt-4 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-xl shadow-xs transition"
            >
              Clear All Filters
            </button>
          )}
        </div>
      ) : viewMode === 'dense_table' ? (
        /* Dense Table View */
        <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-stone-700">
              <thead className="bg-stone-50 border-b border-stone-200 text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Order # &amp; Date</th>
                  <th className="py-3 px-4">Table &amp; Customer</th>
                  <th className="py-3 px-4">Items Summary</th>
                  <th className="py-3 px-4 text-right">Bill Total (₹)</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  const isPaidPhonePe = order.paymentStatus === 'phonepe_upi_paid';
                  const isPaidCash = order.paymentStatus === 'counter_collected';
                  const isServed = order.status === 'served';
                  const isCancelled = order.status === 'cancelled' || order.status === 'rejected';

                  return (
                    <React.Fragment key={order.id}>
                      <tr className="hover:bg-stone-50/75 transition cursor-pointer" onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}>
                        {/* Order # and Date */}
                        <td className="py-3.5 px-4 font-mono">
                          <div className="font-bold text-stone-900">{order.orderNumber}</div>
                          <div className="text-[10px] text-stone-400 mt-0.5">{formatDateTime(order.createdAt)}</div>
                        </td>

                        {/* Table & Customer */}
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-stone-800 bg-stone-100 px-2 py-0.5 rounded-md text-[11px]">
                            {order.tableNumber}
                          </span>
                          <div className="text-[11px] text-stone-600 mt-1">
                            {order.customerName || 'Walk-in Guest'}
                            {order.customerPhone && (
                              <span className="text-[10px] text-stone-400 block font-mono">
                                +91 {order.customerPhone}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Items summary */}
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="text-[11px] text-stone-800 font-medium truncate">
                            {order.items.map((it) => `${it.quantity}x ${it.name}`).join(', ')}
                          </div>
                          <div className="text-[10px] text-stone-400 mt-0.5 flex items-center gap-2">
                            <span>{order.itemCount} items</span>
                            {order.assignedWaiterName && (
                              <span>• Waiter: {order.assignedWaiterName}</span>
                            )}
                          </div>
                        </td>

                        {/* Bill Total in Rupees */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="font-black text-stone-900 text-sm">
                            ₹{(order.totalPaise / 100).toFixed(2)}
                          </div>
                          {order.coinsRedeemed ? (
                            <div className="text-[10px] text-amber-600 font-medium flex items-center justify-end gap-1">
                              <Coins className="w-3 h-3" />
                              <span>-{order.coinsRedeemed} coins</span>
                            </div>
                          ) : (
                            <div className="text-[10px] text-stone-400">
                              GST ₹{(order.gstPaise / 100).toFixed(2)}
                            </div>
                          )}
                        </td>

                        {/* Payment Status Badge */}
                        <td className="py-3.5 px-4">
                          {isPaidPhonePe ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Smartphone className="w-3 h-3" />
                              <span>PhonePe UPI</span>
                            </span>
                          ) : isPaidCash ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Banknote className="w-3 h-3" />
                              <span>Cash Collected</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock className="w-3 h-3" />
                              <span>Unpaid / Void</span>
                            </span>
                          )}
                        </td>

                        {/* Order Status Badge */}
                        <td className="py-3.5 px-4">
                          {isServed ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Completed</span>
                            </span>
                          ) : order.status === 'cancelled' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800" title={order.cancellationReason}>
                              <XCircle className="w-3 h-3" />
                              <span>Cancelled</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-red-100 text-red-800" title={order.cancellationReason}>
                              <XCircle className="w-3 h-3" />
                              <span>Rejected</span>
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setSelectedReceiptOrder(order)}
                              className="p-1.5 text-stone-600 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition"
                              title="View Tax Invoice Receipt"
                            >
                              <Receipt className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                              className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg transition"
                              title="Toggle details"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Order Details Row */}
                      {isExpanded && (
                        <tr className="bg-stone-50/90 border-b border-stone-200">
                          <td colSpan={7} className="p-4">
                            <div className="bg-white p-4 rounded-xl border border-stone-200/80 shadow-2xs space-y-3">
                              <div className="flex items-center justify-between text-xs font-semibold text-stone-700 border-b border-stone-100 pb-2">
                                <span>Itemized Bill Details</span>
                                {order.cancellationReason && (
                                  <span className="text-rose-600 text-xs">
                                    Reason for cancellation: <span className="font-normal italic">{order.cancellationReason}</span>
                                  </span>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                {order.items.map((it, idx) => (
                                  <div key={idx} className="flex items-center justify-between text-xs text-stone-800">
                                    <div className="flex items-center gap-2">
                                      <span className={`w-2 h-2 rounded-full ${it.isVeg ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                      <span className="font-medium">{it.name}</span>
                                      <span className="text-stone-400">× {it.quantity}</span>
                                      {it.notes && (
                                        <span className="text-[10px] text-stone-400 italic">({it.notes})</span>
                                      )}
                                    </div>
                                    <span className="font-mono text-stone-700 font-semibold">
                                      ₹{(it.subtotalPaise / 100).toFixed(2)}
                                    </span>
                                  </div>
                                ))}
                              </div>

                              <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
                                <div>
                                  Subtotal: ₹{(order.subtotalPaise / 100).toFixed(2)} • GST ({restaurant.gstPercentage}%): ₹{(order.gstPaise / 100).toFixed(2)}
                                  {order.coinsEarned ? ` • Coins Earned: ${order.coinsEarned}` : ''}
                                </div>
                                <button
                                  onClick={() => setSelectedReceiptOrder(order)}
                                  className="flex items-center gap-1 text-orange-600 hover:text-orange-700 font-semibold text-xs"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Print Tax Receipt</span>
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredOrders.map((order) => {
            const isServed = order.status === 'served';
            const isPaidPhonePe = order.paymentStatus === 'phonepe_upi_paid';

            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono font-bold text-sm text-stone-900">{order.orderNumber}</span>
                      <p className="text-[10px] text-stone-400">{formatDateTime(order.createdAt)}</p>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        isServed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {isServed ? 'Completed' : order.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center gap-2 text-xs">
                    <span className="bg-stone-100 text-stone-800 px-2 py-0.5 rounded-md font-bold">
                      {order.tableNumber}
                    </span>
                    <span className="text-stone-500 truncate">
                      {order.customerName || 'Walk-in Guest'}
                    </span>
                  </div>

                  {/* Items */}
                  <div className="mt-3 pt-2.5 border-t border-stone-100 space-y-1 text-xs">
                    {order.items.map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between text-stone-700">
                        <span className="truncate pr-2">{it.quantity}x {it.name}</span>
                        <span className="font-mono text-stone-500">₹{(it.subtotalPaise / 100).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  {order.cancellationReason && (
                    <div className="mt-2.5 p-2 bg-rose-50 border border-rose-100 rounded-lg text-[10px] text-rose-700">
                      Reason: {order.cancellationReason}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between">
                  <div>
                    <span className="text-base font-black text-stone-900">
                      ₹{(order.totalPaise / 100).toFixed(2)}
                    </span>
                    <span className="text-[10px] text-stone-400 block font-medium">
                      {isPaidPhonePe ? 'PhonePe UPI' : order.paymentStatus === 'counter_collected' ? 'Cash' : 'Void'}
                    </span>
                  </div>

                  <button
                    onClick={() => setSelectedReceiptOrder(order)}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 transition"
                  >
                    <Receipt className="w-3.5 h-3.5 text-orange-600" />
                    <span>Receipt</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Thermal Bill Receipt Modal */}
      {selectedReceiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Printable Receipt Paper */}
            <div className="bg-stone-50 border border-dashed border-stone-300 p-5 rounded-2xl font-mono text-xs text-stone-800 space-y-3">
              {/* Restaurant Header */}
              <div className="text-center pb-2 border-b border-dashed border-stone-300 space-y-0.5">
                <h4 className="font-bold text-sm text-stone-900 uppercase tracking-tight">{restaurant.name}</h4>
                <p className="text-[10px] text-stone-500">{restaurant.address}, {restaurant.city}</p>
                <p className="text-[10px] text-stone-500">Phone: {restaurant.phone}</p>
                <p className="text-[10px] text-stone-500">GSTIN: 29AABCU9603R1ZM (Regular Tax)</p>
              </div>

              {/* Order Meta */}
              <div className="flex justify-between text-[11px] pt-1">
                <div>
                  <div><span className="font-bold">Bill No:</span> {selectedReceiptOrder.orderNumber}</div>
                  <div><span className="font-bold">Table:</span> {selectedReceiptOrder.tableNumber}</div>
                </div>
                <div className="text-right">
                  <div>{formatDateTime(selectedReceiptOrder.createdAt)}</div>
                  <div><span className="font-bold">Guest:</span> {selectedReceiptOrder.customerName || 'Walk-in'}</div>
                </div>
              </div>

              {/* Items Table */}
              <div className="border-t border-b border-dashed border-stone-300 py-2 space-y-1.5">
                <div className="flex justify-between font-bold text-[10px] uppercase text-stone-500">
                  <span>Item &amp; Qty</span>
                  <span>Amount</span>
                </div>
                {selectedReceiptOrder.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between text-xs">
                    <span className="truncate pr-2">{it.quantity} × {it.name}</span>
                    <span>₹{(it.subtotalPaise / 100).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              {/* Tax & Totals */}
              <div className="space-y-1 text-xs pt-1">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal:</span>
                  <span>₹{(selectedReceiptOrder.subtotalPaise / 100).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>GST ({restaurant.gstPercentage}%):</span>
                  <span>₹{(selectedReceiptOrder.gstPaise / 100).toFixed(2)}</span>
                </div>
                {selectedReceiptOrder.coinDiscountPaise ? (
                  <div className="flex justify-between text-amber-700">
                    <span>Coin Discount ({selectedReceiptOrder.coinsRedeemed} coins):</span>
                    <span>-₹{(selectedReceiptOrder.coinDiscountPaise / 100).toFixed(2)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-sm font-bold text-stone-900 border-t border-dashed border-stone-300 pt-1.5">
                  <span>Grand Total:</span>
                  <span>₹{(selectedReceiptOrder.totalPaise / 100).toFixed(2)}</span>
                </div>
              </div>

              {/* Payment Info */}
              <div className="text-[10px] text-stone-500 text-center pt-2 border-t border-dashed border-stone-300">
                Payment Status: <span className="font-bold uppercase text-stone-800">{selectedReceiptOrder.paymentStatus.replace('_', ' ')}</span>
                {selectedReceiptOrder.upiTransactionId && (
                  <div className="mt-0.5">UPI Ref: {selectedReceiptOrder.upiTransactionId}</div>
                )}
                <div className="mt-2 text-stone-400">Thank you for dining with us! 🙏</div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </button>
              <button
                onClick={() => setSelectedReceiptOrder(null)}
                className="py-2.5 px-4 bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs rounded-xl transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
