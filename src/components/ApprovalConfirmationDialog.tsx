import React from 'react';
import { useCurrentDbName } from '../hooks/useCurrentDbName';

interface Batch {
  batchId: string;
  owner: string;
  typeDisplay: string;
  recordCount: number;
}

interface ApprovalConfirmationDialogProps {
  selectedBatches: Batch[];
  onApprove: () => void;
  onCancel: () => void;
  isLoading: boolean;
}

export default function ApprovalConfirmationDialog({
  selectedBatches,
  onApprove,
  onCancel,
  isLoading,
}: ApprovalConfirmationDialogProps) {
  const totalRecords = selectedBatches.reduce((sum, b) => sum + b.recordCount, 0);
  const dbName = useCurrentDbName();

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4 p-6 space-y-6">
        {/* Header */}
        <div>
          <h2 className="text-xl font-bold text-neutral-900">Confirm Batch Approval</h2>
          <p className="text-sm text-neutral-600 mt-1">
            Do you want to approve the following batches?
          </p>
        </div>

        {/* Summary */}
        <div className="bg-blue-50 border border-blue-200 rounded p-4 space-y-3 max-h-64 overflow-y-auto">
          <div className="text-sm text-blue-900">
            {selectedBatches.map((batch) => (
              <div key={batch.batchId} className="flex justify-between py-2 border-b border-blue-200 last:border-b-0">
                <div>
                  <p className="font-semibold">{batch.typeDisplay}</p>
                  <p className="text-xs text-blue-700">Owner: {batch.owner}</p>
                </div>
                <p className="font-mono font-semibold text-right">
                  {batch.recordCount.toLocaleString()}
                </p>
              </div>
            ))}
            <div className="border-t border-blue-300 mt-3 pt-3 flex justify-between font-semibold">
              <span>Total Records:</span>
              <span className="font-mono">{totalRecords.toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Information */}
        <div className="bg-amber-50 border border-amber-200 rounded p-4 text-sm text-amber-900">
          <p>
            ⚠️ Approved records will be promoted to <strong>{dbName}</strong> and removed from staging.
          </p>
        </div>

        {/* Buttons */}
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={isLoading}
            className="flex-1 px-4 py-2 border border-neutral-300 rounded font-medium text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onApprove}
            disabled={isLoading}
            className="flex-1 px-4 py-2 bg-green-600 text-white rounded font-medium text-sm hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <span className="inline-block animate-spin">↻</span>
                Approving...
              </>
            ) : (
              'Approve'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
