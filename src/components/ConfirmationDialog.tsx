import React from 'react';

interface ConfirmationDialogProps {
  typeBreakdown: Record<string, number>;
  recordTotal: number;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading: boolean;
}

export default function ConfirmationDialog({
  typeBreakdown,
  recordTotal,
  onConfirm,
  onCancel,
  isLoading,
}: ConfirmationDialogProps) {
  const getTypeDisplayName = (type: string) => {
    const names = { S: 'BY SEASON', D: 'BY DATE-RANGE', LS: 'BY SEASON+LOC', LD: 'BY DATE+LOC' };
    return names[type] || type;
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4 p-6 space-y-6">
        {/* Header */}
        <div>
          <h2 className="text-xl font-bold text-neutral-900">Confirm Staging</h2>
          <p className="text-sm text-neutral-600 mt-1">
            Review the records to be staged before confirming
          </p>
        </div>

        {/* Summary */}
        <div className="bg-blue-50 border border-blue-200 rounded p-4 space-y-3">
          <div className="text-sm text-blue-900">
            <p className="font-semibold mb-2">Records to Stage:</p>
            <div className="space-y-1">
              {Object.entries(typeBreakdown).map(([type, count]) => (
                count > 0 && (
                  <p key={type} className="flex justify-between">
                    <span>{getTypeDisplayName(type)}:</span>
                    <span className="font-mono font-semibold">{count.toLocaleString()}</span>
                  </p>
                )
              ))}
            </div>
            <div className="border-t border-blue-200 mt-2 pt-2 flex justify-between font-semibold">
              <span>Total:</span>
              <span className="font-mono">{recordTotal.toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Information */}
        <div className="bg-amber-50 border border-amber-200 rounded p-4 text-sm text-amber-900">
          <p>
            ℹ️ Records will be organized into separate batches by pricing type for independent approval.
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
            onClick={onConfirm}
            disabled={isLoading}
            className="flex-1 px-4 py-2 bg-blue-600 text-white rounded font-medium text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <span className="inline-block animate-spin">↻</span>
                Staging...
              </>
            ) : (
              'Confirm Staging'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
