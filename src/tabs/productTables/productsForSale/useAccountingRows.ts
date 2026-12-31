import { useMemo } from 'react';
import { useModalCachedFetch } from '../../../hooks/useModalCachedFetch';
import { useModalSession } from '../../../context/ModalSessionContext';
import { AccountingRow, AccountingValues, SEGMENT_KEYS } from './accountingTypes';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export type AccountingEdits = Record<string, AccountingValues>;

type SaleLocation = { location_code: number; location_desc: string; assigned: number };
type Component = { component_code: string; component_desc: string };

const emptyRow = (saleCode: string, saleName: string, productCode: string, product: string): AccountingRow => {
  const row = {
    rowKey: `${saleCode}|${productCode}`,
    sale_location_code: Number(saleCode),
    sale_location: saleName,
    product_code: productCode,
    product,
    revenue_location_code: null,
    revenue_location: '',
    operator_id: null,
    update_date: null,
  } as AccountingRow;
  SEGMENT_KEYS.forEach((key) => {
    row[key] = '';
  });
  return row;
};

/** Saved accounting rows plus the unsaved Location, Component and Accounting changes for a PHC. */
export function useAccountingRows(productPhc: string) {
  const { tabForms, getDataCache } = useModalSession();

  const { data, loading, error } = useModalCachedFetch<AccountingRow[]>(
    `accounting-${productPhc}`,
    async () => {
      const res = await fetch(`${API_BASE}/api/products/${encodeURIComponent(productPhc)}/accounting`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()).rows;
    },
    !!productPhc
  );

  const edits: AccountingEdits = tabForms[`accounting:${productPhc}`]?.edits ?? {};
  const checked: string[] | undefined = tabForms[`saleLocations:${productPhc}`]?.checked;
  const assigned: Component[] | undefined = tabForms[`productComponents:${productPhc}`]?.assigned;
  const locationList: SaleLocation[] = getDataCache(`sale-locations-${productPhc}`)?.locations ?? [];
  const componentList: Component[] = getDataCache(`product-components-${productPhc}`) ?? [];

  const result = useMemo(() => {
    const originalLocations = new Set(locationList.filter((l) => l.assigned).map((l) => String(l.location_code)));
    const currentLocations = new Set(checked ?? originalLocations);
    const addedLocations = checked ? checked.filter((c) => !originalLocations.has(c)) : [];
    const removedLocations = new Set(checked ? [...originalLocations].filter((c) => !currentLocations.has(c)) : []);

    const originalComponents = new Set(componentList.map((c) => String(c.component_code)));
    const currentComponents = new Set((assigned ?? componentList).map((c) => String(c.component_code)));
    const addedComponents = assigned ? [...currentComponents].filter((c) => !originalComponents.has(c)) : [];
    const removedComponents = new Set(
      assigned ? [...originalComponents].filter((c) => !currentComponents.has(c)) : []
    );

    const saved = (data ?? []).map((r) => ({ ...r, rowKey: `${r.sale_location_code}|${r.product_code}` }));
    const kept = saved.filter(
      (r) =>
        !removedLocations.has(String(r.sale_location_code)) && !removedComponents.has(String(r.product_code))
    );

    const locationNames = new Map(locationList.map((l) => [String(l.location_code), l.location_desc]));
    saved.forEach((r) => locationNames.set(String(r.sale_location_code), r.sale_location));
    const productNames = new Map<string, string>();
    saved.forEach((r) => productNames.set(String(r.product_code), r.product));
    (assigned ?? componentList).forEach((c) => productNames.set(String(c.component_code), c.component_desc));

    const savedKeys = new Set(saved.map((r) => r.rowKey));
    const added = new Map<string, AccountingRow>();
    const addRow = (location: string, component: string) => {
      const row = emptyRow(location, locationNames.get(location) ?? location, component, productNames.get(component) ?? component);
      if (!savedKeys.has(row.rowKey)) added.set(row.rowKey, row);
    };

    // A new location gets every component; a new component gets every location.
    addedLocations.forEach((location) => currentComponents.forEach((component) => addRow(location, component)));
    const allLocations = new Set([
      ...saved.map((r) => String(r.sale_location_code)).filter((c) => !removedLocations.has(c)),
      ...addedLocations,
    ]);
    addedComponents.forEach((component) => allLocations.forEach((location) => addRow(location, component)));

    const rows = [...added.values(), ...kept].map((r) => ({ ...r, ...edits[r.rowKey] }));

    return {
      rows,
      unassignedCount: rows.filter((r) => added.has(r.rowKey) && r.revenue_location_code === null).length,
      editedCount: rows.filter((r) => edits[r.rowKey]).length,
      listsChanged:
        addedLocations.length + removedLocations.size + addedComponents.length + removedComponents.size > 0,
    };
  }, [data, edits, checked, assigned, locationList, componentList]);

  return { ...result, savedRows: data, loading, error };
}
