import React from 'react';
import { useCurrentDbName } from '../hooks/useCurrentDbName';

interface Batch {
  batchId: string;
  typeDisplay: string;
  recordsCopied: number;
}

interface ApprovalSuccessDialogProps {
  approvedBatches: Batch[];
  onClose: () => void;
}

export default function ApprovalSuccessDialog({
  approvedBatches,
  onClose,
}: ApprovalSuccessDialogProps) {
  const totalRecords = approvedBatches.reduce((sum, b) => sum + b.recordsCopied, 0);
  const dbName = useCurrentDbName();

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4 p-6 space-y-6">
        {/* Success Icon */}
        <div className="flex justify-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
            <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
        </div>

        {/* Header */}
        <div className="text-center">
          <h2 className="text-xl font-bold text-neutral-900">Approval Successful</h2>
          <p className="text-sm text-neutral-600 mt-1">
            Batches have been approved and promoted to {dbName}
          </p>
        </div>

        {/* Summary */}
        <div className="bg-green-50 border border-green-200 rounded p-4 space-y-3">
          <div className="text-sm text-green-900 space-y-2">
            {approvedBatches.map((batch) => (
              <div key={batch.batchId} className="flex justify-between py-1">
                <span>{batch.typeDisplay}</span>
                <span className="font-mono font-semibold">
                  {batch.recordsCopied.toLocaleString()} records
                </span>
              </div>
            ))}
            <div className="border-t border-green-300 pt-2 mt-2 flex justify-between font-semibold">
              <span>Total Approved:</span>
              <span className="font-mono">{totalRecords.toLocaleString()} records</span>
            </div>
          </div>
        </div>

        {/* Information */}
        <div className="bg-blue-50 border border-blue-200 rounded p-4 text-sm text-blue-900">
          <p>
            ✓ Records have been copied to {dbName} tables and removed from staging.
          </p>
        </div>

        {/* Button */}
        <button
          onClick={onClose}
          className="w-full px-4 py-2 bg-green-600 text-white rounded font-medium text-sm hover:bg-green-700"
        >
          Back to Staged Batches
        </button>
      </div>
    </div>
  );
}
