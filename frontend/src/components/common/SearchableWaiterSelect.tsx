import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, MapPin, Search, UserCheck, X } from 'lucide-react';
import { Order, Waiter } from '../../types';

export type WaiterDutyStatus = 'Free' | 'Serving' | 'Off Duty';

interface EnrichedWaiterOption {
  waiter: Waiter;
  status: WaiterDutyStatus;
  activeCount: number;
  activeTables: string[];
  sectionLabel: string;
  matchesTableSection: boolean;
}

export interface SearchableWaiterSelectProps {
  waiters: Waiter[];
  orders: Order[];
  value?: string;
  onChange: (waiterId: string) => void;
  tableSection?: string;
  placeholder?: string;
  compact?: boolean;
  className?: string;
}

const ACTIVE_ORDER_STATUSES = new Set(['pending', 'accepted', 'preparing', 'ready']);

export const SearchableWaiterSelect: React.FC<SearchableWaiterSelectProps> = ({
  waiters,
  orders,
  value = '',
  onChange,
  tableSection,
  placeholder = 'Assign Waiter...',
  compact = false,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  }>({ top: 0, left: 0, width: 296, openUpward: false });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Compute live waiter workload from active dine-in orders
  const waiterLoadMap = useMemo(() => {
    const map = new Map<string, { count: number; tables: string[] }>();
    orders.forEach((ord) => {
      if (!ord.assignedWaiterId || !ACTIVE_ORDER_STATUSES.has(ord.status)) return;
      const entry = map.get(ord.assignedWaiterId) || { count: 0, tables: [] };
      entry.count += 1;
      if (ord.tableNumber && !entry.tables.includes(ord.tableNumber)) {
        entry.tables.push(ord.tableNumber);
      }
      map.set(ord.assignedWaiterId, entry);
    });
    return map;
  }, [orders]);

  // Exclude inactive waiters and prioritize active ones (matching section + Free first)
  const activeWaiters = useMemo(
    () => waiters.filter((w) => w.isActive !== false),
    [waiters]
  );

  const enrichedOptions = useMemo<EnrichedWaiterOption[]>(() => {
    const normalizedTableSec = (tableSection || '').trim().toLowerCase();

    const list = activeWaiters.map((w) => {
      const load = waiterLoadMap.get(w.id) || { count: 0, tables: [] };
      const status: WaiterDutyStatus = load.count > 0 ? 'Serving' : 'Free';
      const sections = w.assignedSections || [];
      const sectionLabel = sections.length > 0 ? sections.join(', ') : 'All Sections';
      const matchesTableSection = Boolean(
        normalizedTableSec &&
          sections.some((sec) => {
            const s = sec.toLowerCase();
            return s === normalizedTableSec || s.includes(normalizedTableSec) || normalizedTableSec.includes(s);
          })
      );

      return {
        waiter: w,
        status,
        activeCount: load.count,
        activeTables: load.tables,
        sectionLabel,
        matchesTableSection,
      };
    });

    const rankWeight = (opt: EnrichedWaiterOption): number => {
      if (opt.status === 'Free' && opt.matchesTableSection) return 100;
      if (opt.status === 'Free') return 150;
      if (opt.status === 'Serving' && opt.matchesTableSection) return 200 + opt.activeCount;
      return 250 + opt.activeCount;
    };

    return list.sort((a, b) => {
      const diff = rankWeight(a) - rankWeight(b);
      if (diff !== 0) return diff;
      return a.waiter.name.localeCompare(b.waiter.name);
    });
  }, [activeWaiters, waiterLoadMap, tableSection]);

  const filteredOptions = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return enrichedOptions;
    return enrichedOptions.filter((opt) => {
      const haystack = [
        opt.waiter.name,
        opt.waiter.employeeCode,
        opt.sectionLabel,
        opt.status,
        opt.activeTables.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [enrichedOptions, queryText]);

  const selectedOption = useMemo(
    () => enrichedOptions.find((opt) => opt.waiter.id === value) || null,
    [enrichedOptions, value]
  );

  const inactiveAssignedWaiter = useMemo(
    () =>
      !selectedOption && value
        ? waiters.find((w) => w.id === value && w.isActive === false) || null
        : null,
    [selectedOption, value, waiters]
  );

  // Position portal cleanly relative to trigger and viewport
  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = Math.min(Math.max(rect.width, 300), window.innerWidth - 16);
    const estimatedMenuHeight = 320;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight;

    let left = rect.left;
    if (left + menuWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuWidth - 8);
    }

    setCoords({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left,
      width: menuWidth,
      openUpward,
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    setHighlightedIndex(0);

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleScrollOrResize = () => updatePosition();
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleOutsideClick);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  const handleSelect = (waiterId: string) => {
    onChange(waiterId);
    setIsOpen(false);
    setQueryText('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setQueryText('');
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0
          ? 0
          : (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
      return;
    }
    if (e.key === 'Enter' && filteredOptions[highlightedIndex]) {
      e.preventDefault();
      handleSelect(filteredOptions[highlightedIndex].waiter.id);
    }
  };

  const statusTextColor = (status: WaiterDutyStatus) => {
    if (status === 'Free') return 'text-emerald-700';
    if (status === 'Serving') return 'text-amber-700';
    return 'text-stone-400';
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full text-left bg-stone-50 hover:bg-white border transition rounded-xl flex items-center justify-between gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
          isOpen ? 'border-orange-500 bg-white' : 'border-stone-200'
        } ${compact ? 'min-h-[34px] px-2.5 py-1.5' : 'min-h-[40px] px-3 py-1.5'}`}
      >
        <div className="min-w-0 flex-1">
          {selectedOption ? (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 truncate">
                <span className="truncate">{selectedOption.waiter.name}</span>
                <span className="text-[11px] font-mono text-stone-400 shrink-0 tabular-nums">
                  {selectedOption.waiter.employeeCode}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] truncate leading-tight mt-0.5">
                <span className={`font-semibold shrink-0 ${statusTextColor(selectedOption.status)}`}>
                  {selectedOption.status}
                  {selectedOption.activeCount > 0 ? ` (${selectedOption.activeCount})` : ''}
                </span>
                <span className="text-stone-300" aria-hidden="true">
                  &middot;
                </span>
                <span className="text-stone-500 truncate">{selectedOption.sectionLabel}</span>
              </div>
            </div>
          ) : inactiveAssignedWaiter ? (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 truncate">
                <span className="truncate">{inactiveAssignedWaiter.name}</span>
                <span className="text-[11px] font-mono text-stone-400 shrink-0 tabular-nums">
                  {inactiveAssignedWaiter.employeeCode}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] truncate leading-tight mt-0.5">
                <span className="font-semibold shrink-0 text-stone-500">Inactive</span>
                <span className="text-stone-300" aria-hidden="true">
                  &middot;
                </span>
                <span className="text-amber-700 truncate">Reassign recommended</span>
              </div>
            </div>
          ) : (
            <span className="text-xs text-stone-500 font-medium truncate block">
              {placeholder}
            </span>
          )}
        </div>

        <ChevronDown
          className={`w-3.5 h-3.5 text-stone-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-stone-700' : ''
          }`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUpward ? 'translateY(-100%)' : 'none',
              zIndex: 9999,
            }}
            className="bg-white rounded-2xl border border-stone-200 shadow-xl overflow-hidden text-xs"
          >
            {/* Search Input Header */}
            <div className="p-2 border-b border-stone-100 bg-stone-50/70">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  placeholder="Search waiter, section, Free/Serving..."
                  className="w-full pl-8 pr-7 py-1.5 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-orange-500"
                />
                {queryText && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueryText('');
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 text-stone-400 hover:text-stone-700"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {tableSection && (
                <div className="mt-1.5 px-1 flex items-center gap-1 text-[11px] text-stone-500">
                  <MapPin className="w-3 h-3 text-orange-600 shrink-0" />
                  <span className="truncate">
                    Order section: <strong className="text-stone-700">{tableSection}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Waiter Options List */}
            <div role="listbox" className="max-h-64 overflow-y-auto divide-y divide-stone-100">
              {value && (
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className="w-full px-3 py-2 text-left text-[11px] font-medium text-stone-500 hover:bg-stone-50 hover:text-stone-900 transition flex items-center justify-between"
                >
                  <span>Unassign waiter</span>
                  <span className="text-stone-400">Clear</span>
                </button>
              )}

              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.waiter.id === value;
                  const isHighlighted = idx === highlightedIndex;

                  return (
                    <button
                      key={opt.waiter.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(opt.waiter.id)}
                      className={`w-full px-3 py-2.5 text-left transition flex items-start justify-between gap-2.5 ${
                        isSelected
                          ? 'bg-orange-50/70'
                          : isHighlighted
                          ? 'bg-stone-50'
                          : 'bg-white hover:bg-stone-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-stone-900 truncate">
                            {opt.waiter.name}
                          </span>
                          <span className="font-mono text-[11px] text-stone-400 tabular-nums shrink-0">
                            {opt.waiter.employeeCode}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-stone-500">
                          <span className="truncate">{opt.sectionLabel}</span>
                          {opt.matchesTableSection && (
                            <>
                              <span className="text-stone-300" aria-hidden="true">
                                &middot;
                              </span>
                              <span className="text-orange-700 font-medium">Matches section</span>
                            </>
                          )}
                          {opt.activeTables.length > 0 && (
                            <>
                              <span className="text-stone-300" aria-hidden="true">
                                &middot;
                              </span>
                              <span className="text-stone-500 truncate">
                                {opt.activeTables.join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pt-0.5">
                        <span
                          className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${statusTextColor(
                            opt.status
                          )}`}
                        >
                          {opt.status === 'Serving'
                            ? `Serving (${opt.activeCount})`
                            : opt.status}
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0" />}
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="px-4 py-6 text-center text-stone-500 space-y-1">
                  <UserCheck className="w-5 h-5 text-stone-300 mx-auto" />
                  <div className="text-xs font-medium text-stone-700">
                    {activeWaiters.length === 0 ? 'No active waiters available' : 'No matching waiters'}
                  </div>
                  <div className="text-[11px] text-stone-400">
                    {activeWaiters.length === 0
                      ? 'Activate a waiter in the Waiter Directory to assign orders.'
                      : 'Try searching by name, code, Free, Serving, or section.'}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
