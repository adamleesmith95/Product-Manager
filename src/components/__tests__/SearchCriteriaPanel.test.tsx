import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SearchCriteriaPanel from '../SearchCriteriaPanel';

test('enables Finish only once a filter is entered', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [] });
  render(
    <SearchCriteriaPanel
      onExportStart={jest.fn()}
      onExportComplete={jest.fn()}
      onExportError={jest.fn()}
      onDownload={jest.fn()}
      isLoading={false}
    />
  );
  const finish = screen.getByRole('button', { name: 'Finish' });
  expect(finish).toBeDisabled();

  await userEvent.type(screen.getAllByRole('textbox')[0], '12345');
    await userEvent.tab(); // codes are parsed on blur
  expect(finish).toBeEnabled();
});
