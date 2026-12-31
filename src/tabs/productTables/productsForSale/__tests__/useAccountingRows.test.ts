import { renderHook } from '@testing-library/react';
import { useModalCachedFetch } from '../../../../hooks/useModalCachedFetch';
import { useModalSession } from '../../../../context/ModalSessionContext';
import { useAccountingRows } from '../useAccountingRows';

jest.mock('../../../../hooks/useModalCachedFetch', () => ({ useModalCachedFetch: jest.fn() }));
jest.mock('../../../../context/ModalSessionContext', () => ({ useModalSession: jest.fn() }));

const savedRow = (sale: number, product: string) => ({
  sale_location_code: sale,
  sale_location: `Location ${sale}`,
  product_code: product,
  product: `Product ${product}`,
  revenue_location_code: 9,
});

function render(tabForms: Record<string, unknown> = {}) {
  (useModalCachedFetch as jest.Mock).mockReturnValue({
    data: [savedRow(1, 'A'), savedRow(2, 'A')],
    loading: false,
    error: null,
  });
  (useModalSession as jest.Mock).mockReturnValue({
    tabForms,
    getDataCache: (key: string) =>
      key.startsWith('sale-locations')
        ? {
            locations: [
              { location_code: 1, location_desc: 'Location 1', assigned: 1 },
              { location_code: 2, location_desc: 'Location 2', assigned: 1 },
              { location_code: 3, location_desc: 'Location 3', assigned: 0 },
            ],
          }
        : [{ component_code: 'A', component_desc: 'Product A' }],
  });
  return renderHook(() => useAccountingRows('100')).result.current;
}

const keys = (rows: { rowKey: string }[]) => rows.map((r) => r.rowKey).sort();

test('shows the saved rows when nothing has changed', () => {
  const result = render();
  expect(keys(result.rows)).toEqual(['1|A', '2|A']);
  expect(result.listsChanged).toBe(false);
});

test('gives a new location every component and drops a removed location', () => {
  const result = render({ 'saleLocations:100': { checked: ['1', '3'] } });
  expect(keys(result.rows)).toEqual(['1|A', '3|A']);
  expect(result.unassignedCount).toBe(1);
  expect(result.listsChanged).toBe(true);
});

test('gives a new component every location and drops a removed component', () => {
  const result = render({
    'productComponents:100': { assigned: [{ component_code: 'B', component_desc: 'Product B' }] },
  });
  expect(keys(result.rows)).toEqual(['1|B', '2|B']);
  expect(result.unassignedCount).toBe(2);
});

test('applies unsaved edits and counts them', () => {
  const result = render({ 'accounting:100': { edits: { '1|A': { revenue_location_code: 5 } } } });
  expect(result.rows.find((r) => r.rowKey === '1|A')?.revenue_location_code).toBe(5);
  expect(result.editedCount).toBe(1);
});
