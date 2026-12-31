import { render, screen } from '@testing-library/react';
import ApprovalConfirmationDialog from '../ApprovalConfirmationDialog';

test('names the connected database before approving', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue({ json: async () => ({ serverKey: 'lhotse' }) });
  render(
    <ApprovalConfirmationDialog selectedBatches={[]} onApprove={jest.fn()} onCancel={jest.fn()} isLoading={false} />
  );
  expect(await screen.findByText('Lhotse')).toBeInTheDocument();
});
