import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountingModifyModal from '../AccountingModifyModal';
import { AccountingRow, SEGMENT_KEYS } from '../accountingTypes';

const row = {
  rowKey: '1|A',
  sale_location_code: 1,
  sale_location: 'Location 1',
  product_code: 'A',
  product: 'Product A',
  revenue_location_code: 9,
  revenue_location: 'Revenue 9',
  operator_id: null,
  update_date: null,
  ...Object.fromEntries(SEGMENT_KEYS.map((key) => [key, ''])),
} as AccountingRow;

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});

function setup() {
  const onOk = jest.fn();
  render(<AccountingModifyModal row={row} revenueLocations={[]} onOk={onOk} onCancel={jest.fn()} />);
  return { onOk, user: userEvent.setup(), ok: screen.getByRole('button', { name: 'OK' }) };
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  for (const group of ['Earned', 'Unearned']) {
    for (const n of [1, 2, 3]) {
      await user.type(screen.getByLabelText(`${group} segment ${n}`), `${n}`);
    }
  }
}

test('keeps OK disabled until Earned and Unearned segments 1-3 are filled', async () => {
  const { user, ok } = setup();
  expect(ok).toBeDisabled();
  await fillRequired(user);
  expect(ok).toBeEnabled();
});

test('returns the values once the accounting validates', async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ invalid: [] }) });
  const { user, ok, onOk } = setup();
  await fillRequired(user);
  await user.click(ok);
  expect(onOk).toHaveBeenCalledWith(expect.objectContaining({ earned_segment1: '1', unearned_segment3: '3' }));
});

test('stays open and reports the invalid rows', async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ invalid: ['Earned'] }) });
  const { user, ok, onOk } = setup();
  await fillRequired(user);
  await user.click(ok);
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid accounting on the Earned row');
  expect(onOk).not.toHaveBeenCalled();
});
