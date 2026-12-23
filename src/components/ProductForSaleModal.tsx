import { useState } from 'react';
import Modal from './Modal';
import ManageProductsForSaleLegacy, { initFormFromProduct } from '../ManageProductsForSale.jsx';
import { useModalSession } from '../context/ModalSessionContext';
import { useAccountingRows } from '../tabs/productTables/productsForSale/useAccountingRows';

type Product = { code: string; description?: string; [key: string]: any };

/** The Manage Product window: keeps unsaved changes across tabs and confirms before discarding them. */
export default function ProductForSaleModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { tabForms, clearForms } = useModalSession();
  const { unassignedCount, editedCount, listsChanged, loading } = useAccountingRows(String(product.code));
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saveClicked, setSaveClicked] = useState(false);

  const general = tabForms.general;
  const generalChanged = !!general && JSON.stringify(general) !== JSON.stringify(initFormFromProduct(product));
  const hasChanges = generalChanged || listsChanged || editedCount > 0;

  const discardAndClose = () => {
    clearForms();
    onClose();
  };
  const requestClose = () => (hasChanges ? setConfirmDiscard(true) : discardAndClose());

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        title={`Manage Product — ${product.description} (${product.code})`}
        headerClassName="pcphc-modal-header"
        titleClassName="pcphc-modal-title"
        panelClassName="pcphc-modal-panel"
        onSave={() => setSaveClicked(true)}
        saveDisabled={loading || unassignedCount > 0}
      >
        <div className="flex flex-col h-full min-h-0">
          {unassignedCount > 0 ? (
            <div role="status" className="shrink-0 px-4 py-1 text-xs bg-amber-50 text-amber-800">
              Save is disabled: {unassignedCount} accounting row(s) still need a revenue location.
            </div>
          ) : (
            saveClicked && (
              <div role="status" className="shrink-0 px-4 py-1 text-xs bg-blue-50 text-blue-800">
                Saving isn't connected yet. Nothing has been written.
              </div>
            )
          )}
          <div className="flex-1 min-h-0">
            <ManageProductsForSaleLegacy product={product} onClose={requestClose} />
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmDiscard}
        nested
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes?"
        maxWidthClass="max-w-md"
        showSaveButton={false}
      >
        <div className="p-4 space-y-4">
          <p className="text-sm text-neutral-800">You have unsaved changes. Closing will discard them.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={discardAndClose} className="px-4 py-1.5 text-sm bg-red-600 text-white rounded hover:bg-red-700">
              Discard
            </button>
            <button type="button" onClick={() => setConfirmDiscard(false)} className="px-4 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50">
              Keep editing
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
