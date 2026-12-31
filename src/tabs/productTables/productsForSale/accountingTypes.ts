export const SEGMENTS = [1, 2, 3, 4] as const;

export const ACCOUNT_GROUPS = [
  { prefix: 'earned', label: 'Earned', gridLabel: 'Earned Seg' },
  { prefix: 'unearned', label: 'Unearned', gridLabel: 'Unearned Seg' },
  { prefix: 'override_discount_earned', label: 'Override Discount Earned', gridLabel: 'Ovr Disc Earned Seg' },
  { prefix: 'override_discount_unearned', label: 'Override Discount Unearned', gridLabel: 'Ovr Disc Unearned Seg' },
  { prefix: 'override_commission_earned', label: 'Override Commission Earned', gridLabel: 'Ovr Comm Earned Seg' },
  { prefix: 'override_commission_unearned', label: 'Override Commission Unearned', gridLabel: 'Ovr Comm Unearned Seg' },
] as const;

export type SegmentKey = `${(typeof ACCOUNT_GROUPS)[number]['prefix']}_segment${(typeof SEGMENTS)[number]}`;

export type Segments = Record<SegmentKey, string | null>;

/** The part of a row that Modify and Copy change. */
export type AccountingValues = Segments & {
  revenue_location_code: number | null;
  revenue_location: string;
};

export type AccountingRow = AccountingValues & {
  rowKey: string;
  sale_location_code: number;
  sale_location: string;
  product_code: string;
  product: string;
  operator_id: string | null;
  update_date: string | null;
};

export type RevenueLocation = { code: number; description: string };

export const SEGMENT_KEYS = ACCOUNT_GROUPS.flatMap((g) =>
  SEGMENTS.map((n) => `${g.prefix}_segment${n}` as SegmentKey)
);

export const valuesOf = (row: AccountingValues): AccountingValues => {
  const values = {
    revenue_location_code: row.revenue_location_code,
    revenue_location: row.revenue_location,
  } as AccountingValues;
  SEGMENT_KEYS.forEach((key) => {
    values[key] = row[key] ?? '';
  });
  return values;
};

export const sameValues = (a: AccountingValues, b: AccountingValues) =>
  a.revenue_location_code === b.revenue_location_code &&
  SEGMENT_KEYS.every((key) => (a[key] ?? '') === (b[key] ?? ''));
