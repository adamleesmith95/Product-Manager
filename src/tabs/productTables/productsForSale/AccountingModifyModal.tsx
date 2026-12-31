import React, { useState } from 'react';
import Modal from '../../../components/Modal';
import LabeledSelect from '../../../components/LabeledSelect';
import {
  ACCOUNT_GROUPS,
  SEGMENTS,
  AccountingRow,
  AccountingValues,
  RevenueLocation,
  SegmentKey,
  sameValues,
  valuesOf,
} from './accountingTypes';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

type Defaults = { earned: string[]; unearned: string[] };

type Props = {
  row: AccountingRow;
  revenueLocations: RevenueLocation[];
  onOk: (values: AccountingValues) => void;
  onCancel: () => void;
};

const withDefaults = (values: AccountingValues, defaults: Defaults): AccountingValues => {
  const next = { ...values };
  SEGMENTS.forEach((n, i) => {
    next[`earned_segment${n}`] = defaults.earned[i];
    next[`unearned_segment${n}`] = defaults.unearned[i];
  });
  return next;
};

export default function AccountingModifyModal({ row, revenueLocations, onOk, onCancel }: Props) {
  const [draft, setDraft] = useState<AccountingValues>(() => valuesOf(row));
  const [pendingDefaults, setPendingDefaults] = useState<Defaults | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setSegment = (key: SegmentKey, value: string) => {
    setInvalid([]);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleRevenueChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value === '' ? null : Number(e.target.value);
    const description = revenueLocations.find((l) => l.code === code)?.description ?? '';
    setDraft((prev) => ({ ...prev, revenue_location_code: code, revenue_location: description }));
    setInvalid([]);
    setError(null);
    if (code === null) return;

    setBusy(true);
    try {
      const query = new URLSearchParams({ revenueLocationCode: String(code), productCode: row.product_code });
      const res = await fetch(`${API_BASE}/api/accounting/defaults?${query}`);
      if (!res.ok) throw new Error('Could not load the default accounting');
      const defaults: Defaults = await res.json();
      const hasAccounting = SEGMENTS.some((n) => draft[`earned_segment${n}`] || draft[`unearned_segment${n}`]);
      if (hasAccounting) setPendingDefaults(defaults);
      else setDraft((prev) => withDefaults(prev, defaults));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the default accounting');
    } finally {
      setBusy(false);
    }
  };

  const handleOk = async () => {
    if (sameValues(draft, valuesOf(row))) {
      onCancel();
      return;
    }

    const entries = (['earned', 'unearned'] as const)
      .map((prefix) => ({
        label: prefix === 'earned' ? 'Earned' : 'Unearned',
        segments: SEGMENTS.map((n) => (draft[`${prefix}_segment${n}`] ?? '').trim()),
      }))
      .filter((entry) => entry.segments.some(Boolean));

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/accounting/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries }),
      });
      if (!res.ok) throw new Error('Could not validate the accounting');
      const result: { invalid: string[] } = await res.json();
      if (result.invalid.length) setInvalid(result.invalid);
      else onOk(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not validate the accounting');
    } finally {
      setBusy(false);
    }
  };

  const complete =
    draft.revenue_location_code !== null &&
    (['earned', 'unearned'] as const).every((prefix) =>
      ([1, 2, 3] as const).every((n) => (draft[`${prefix}_segment${n}`] ?? '').trim())
    );

  const options = revenueLocations.map((l) => ({ value: l.code, label: l.description }));
  // Keep a current value that the lookup no longer returns (e.g. an inactive location).
  if (row.revenue_location_code !== null && !revenueLocations.some((l) => l.code === row.revenue_location_code)) {
    options.unshift({ value: row.revenue_location_code, label: row.revenue_location });
  }

  return (
    <Modal
      open
      nested
      onClose={onCancel}
      title="Location Accounting"
      maxWidthClass="max-w-3xl"
      showSaveButton={false}
    >
      <div className="relative p-4 space-y-4 overflow-auto">
        <p className="text-sm font-semibold text-neutral-800">
          {row.product}, {row.sale_location}, Code = {row.product_code}
        </p>

        <LabeledSelect
          label="Revenue Location"
          options={options}
          value={draft.revenue_location_code ?? ''}
          onChange={handleRevenueChange}
        />

        <div className="space-y-2">
          {ACCOUNT_GROUPS.map((group) => (
            <div key={group.prefix} className="grid grid-cols-[14rem_repeat(4,1fr)] gap-2 items-center">
              <span className={`text-sm ${invalid.includes(group.label) ? 'text-red-700 font-semibold' : 'text-gray-700'}`}>
                {group.label} Accounting
              </span>
              {SEGMENTS.map((n) => {
                const key: SegmentKey = `${group.prefix}_segment${n}`;
                return (
                  <input
                    key={key}
                    aria-label={`${group.label} segment ${n}`}
                    maxLength={16}
                    value={draft[key] ?? ''}
                    onChange={(e) => setSegment(key, e.target.value)}
                    className={`w-full min-w-0 border rounded px-2 py-1 text-sm ${
                      invalid.includes(group.label) ? 'border-red-500' : 'border-gray-300'
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>

        {invalid.length > 0 && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded px-3 py-2 text-sm text-red-700">
            Invalid accounting on the {invalid.join(' and ')} row{invalid.length > 1 ? 's' : ''}.
          </div>
        )}
        {error && <div role="alert" className="text-sm text-red-700">{error}</div>}

        <div className="flex items-center justify-end gap-2">
          {!complete && (
            <span className="mr-auto text-xs text-amber-700">
              OK needs a Revenue Location and Earned and Unearned segments 1-3.
            </span>
          )}
          <button type="button" onClick={handleOk} disabled={busy || !complete} className="px-6 py-1.5 text-sm bg-mtn-dark-blue text-white rounded hover:bg-mtn-dark-blue/90 disabled:opacity-50">
            OK
          </button>
          <button type="button" onClick={onCancel} className="px-4 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50">
            Cancel
          </button>
        </div>

        {pendingDefaults && (
          <div className="absolute inset-0 !mt-0 flex items-center justify-center bg-black/20">
            <div role="alertdialog" aria-label="Override accounting" className="bg-white border border-amber-300 rounded shadow-lg p-4 max-w-md space-y-3">
              <p className="text-sm text-neutral-800">
                Accounting already exists for this entry. Do you want to override the existing accounting with the
                default accounting?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    setDraft((prev) => withDefaults(prev, pendingDefaults));
                    setPendingDefaults(null);
                  }}
                  className="px-4 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Yes
                </button>
                <button type="button" onClick={() => setPendingDefaults(null)} className="px-4 py-1 text-sm border border-gray-300 rounded hover:bg-gray-50">
                  No
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
