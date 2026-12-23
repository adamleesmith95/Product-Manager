import React, { useMemo, useRef, useState } from 'react';
import DataTable, { ColumnDefinition } from '../../../components/shared/DataTable';
import { useModalCachedFetch } from '../../../hooks/useModalCachedFetch';
import { useModalSession } from '../../../context/ModalSessionContext';
import AccountingModifyModal from './AccountingModifyModal';
import {
  ACCOUNT_GROUPS,
  SEGMENTS,
  AccountingRow,
  AccountingValues,
  RevenueLocation,
  sameValues,
  valuesOf,
} from './accountingTypes';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

// Not sortable, so Shift ranges follow the order on screen.
const COLUMNS: ColumnDefinition<AccountingRow>[] = [
  { key: 'sale_location', label: 'Sale Location', width: 180 },
  { key: 'sale_location_code', label: 'Sale Location Code', width: 90 },
  { key: 'product_code', label: 'Product Code', width: 90 },
  { key: 'product', label: 'Product', width: 180 },
  { key: 'revenue_location_code', label: 'Revenue Location Code', width: 90 },
  { key: 'revenue_location', label: 'Revenue Location', width: 180 },
  ...ACCOUNT_GROUPS.flatMap((group) =>
    SEGMENTS.map((n) => ({
      key: `${group.prefix}_segment${n}` as keyof AccountingRow,
      label: `${group.gridLabel} ${n}`,
      width: 90,
    }))
  ),
  { key: 'operator_id', label: 'Operator', width: 100 },
  { key: 'update_date', label: 'Update Date', width: 100 },
];

async function getRows<T>(url: string): Promise<T[]> {
  const res = await fetch(`${API_BASE}${url}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).rows;
}

type Edits = Record<string, AccountingValues>;

export default function AccountingTab({ productPhc }: { productPhc: string }) {
  const { tabForms, setTabForm } = useModalSession();
  const sessionKey = `accounting:${productPhc}`;
  const encodedPhc = encodeURIComponent(productPhc);

  const { data, loading, error } = useModalCachedFetch<AccountingRow[]>(
    `accounting-${productPhc}`,
    () => getRows<AccountingRow>(`/api/products/${encodedPhc}/accounting`),
    !!productPhc
  );
  const { data: revenueLocations, error: lookupError } = useModalCachedFetch<RevenueLocation[]>(
    `revenue-locations-${productPhc}`,
    () => getRows<RevenueLocation>(`/api/products/${encodedPhc}/revenue-locations`),
    !!productPhc
  );

  const [edits, setEdits] = useState<Edits>(() => tabForms[sessionKey]?.edits ?? {});
  // Selection order matters: the first entry is the copy source.
  const [selected, setSelected] = useState<string[]>([]);
  const [modifyKey, setModifyKey] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);

  const rows = useMemo(
    () =>
      (data ?? []).map((row) => {
        const rowKey = `${row.sale_location_code}|${row.product_code}`;
        return { ...row, ...edits[rowKey], rowKey };
      }),
    [data, edits]
  );

  const applyValues = (keys: string[], values: AccountingValues) => {
    const next = { ...edits };
    keys.forEach((key) => {
      const original = data?.find((r) => `${r.sale_location_code}|${r.product_code}` === key);
      if (original && sameValues(valuesOf(original), values)) delete next[key];
      else next[key] = values;
    });
    setEdits(next);
    setTabForm(sessionKey, { edits: next });
  };

  const handleRowClick = (row: AccountingRow, e: React.MouseEvent) => {
    const key = row.rowKey;
    const additive = e.ctrlKey || e.metaKey;

    if (e.shiftKey && anchor.current) {
      const order = rows.map((r) => r.rowKey);
      const [start, end] = [order.indexOf(anchor.current), order.indexOf(key)].sort((a, b) => a - b);
      const range = order.slice(start, end + 1);
      setSelected((prev) => {
        const source = prev[0] && range.includes(prev[0]) ? prev[0] : anchor.current!;
        const base = additive ? prev : [source];
        return [...base, ...range.filter((k) => !base.includes(k))];
      });
      return;
    }

    anchor.current = key;
    if (additive) {
      setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
    } else {
      setSelected([key]);
    }
  };

  const source = rows.find((r) => r.rowKey === selected[0]);
  const modifyRow = rows.find((r) => r.rowKey === modifyKey);
  const changedCount = Object.keys(edits).length;

  if (!productPhc) return <div className="text-sm text-neutral-500 p-2">No product selected.</div>;
  if (error || lookupError) {
    return <div role="alert" className="text-sm text-red-700 p-2">Could not load accounting: {error || lookupError}</div>;
  }

  return (
    <div className="flex flex-col h-full min-h-0 gap-2">
      <p className="text-sm text-neutral-600">
        Click a row to select it, then use Ctrl or Shift to select more. The first row selected is the copy source.
      </p>

      <div className="flex-1 min-h-0 overflow-auto border rounded select-none">
        <DataTable
          columns={COLUMNS}
          data={rows}
          rowKey="rowKey"
          storageKey="phc-accounting"
          selectedRowKeys={selected}
          onRowClick={handleRowClick}
          onRowDoubleClick={(row) => setModifyKey(row.rowKey)}
          loading={loading}
        />
      </div>

      <div className="shrink-0 flex items-center gap-3">
        <button
          type="button"
          onClick={() => source && applyValues(selected.slice(1), valuesOf(source))}
          disabled={selected.length < 2}
          className="px-4 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50"
        >
          Copy to Selected Item(s)
        </button>
        {source && selected.length > 1 && (
          <span className="text-xs text-neutral-600">
            Source: {source.sale_location} / {source.product} → {selected.length - 1} row(s)
          </span>
        )}
        {changedCount > 0 && (
          <span className="text-xs text-amber-700">
            {changedCount} row(s) changed. Saving is not connected yet, so nothing has been written.
          </span>
        )}
        <button
          type="button"
          onClick={() => setModifyKey(selected[0])}
          disabled={selected.length !== 1}
          className="ml-auto px-4 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50"
        >
          Modify...
        </button>
      </div>

      {modifyRow && (
        <AccountingModifyModal
          row={modifyRow}
          revenueLocations={revenueLocations ?? []}
          onOk={(values) => {
            applyValues([modifyRow.rowKey], values);
            setModifyKey(null);
          }}
          onCancel={() => setModifyKey(null)}
        />
      )}
    </div>
  );
}
