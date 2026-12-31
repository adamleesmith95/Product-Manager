import React, { useState, useEffect } from 'react';
import ApprovalConfirmationDialog from './ApprovalConfirmationDialog';
import ApprovalSuccessDialog from './ApprovalSuccessDialog';
import { useCurrentDbName } from '../hooks/useCurrentDbName';

interface Batch {
  batchId: string;
  owner: string;
  updatedDate: string;
  type: string;
  typeDisplay: string;
  recordCount: number;
}

type ApprovedBatch = { batchId: string; typeDisplay: string; recordsCopied: number };

interface StagedBatchesPanelProps {
  onBackToUpload?: () => void;
  embedded?: boolean;
  refreshKey?: number;
  onSelectionChange?: (selected: { batchId: string; type: string }[]) => void;
}

export default function StagedBatchesPanel({ onBackToUpload, embedded = false, refreshKey = 0, onSelectionChange }: StagedBatchesPanelProps) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedBatches, setSelectedBatches] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showApprovalConfirm, setShowApprovalConfirm] = useState(false);
  const [showApprovalSuccess, setShowApprovalSuccess] = useState(false);
  const [approvedBatches, setApprovedBatches] = useState<ApprovedBatch[]>([]);
  const dbName = useCurrentDbName();

  // Fetch pending batches on mount; after new staging (refreshKey > 0) also select the top batch
  useEffect(() => {
    fetchBatches(refreshKey > 0);
  }, [refreshKey]);

  useEffect(() => {
    onSelectionChange?.(
      batches
        .filter((b) => selectedBatches.includes(b.batchId))
        .map((b) => ({ batchId: b.batchId, type: b.type }))
    );
  }, [batches, selectedBatches]);

  const fetchBatches = async (selectTop = false) => {
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/upload-tool/import/batches');
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to fetch batches');
      }

      setBatches(data.batches);
      if (selectTop && data.batches.length > 0) {
        setSelectedBatches([data.batches[0].batchId]);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Error fetching batches';
      setError(errorMsg);
      console.error('[StagedBatchesPanel] Error:', errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleBatchSelect = (batchId: string) => {
    setSelectedBatches(prev =>
      prev.includes(batchId)
        ? prev.filter(id => id !== batchId)
        : [...prev, batchId]
    );
  };

  // Click selects one batch; Ctrl/Cmd+click adds or removes it (Windows-style)
  const handleRowClick = (batchId: string, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      toggleBatchSelect(batchId);
    } else {
      setSelectedBatches([batchId]);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedBatches.length === 0 || isLoading) return;

    const count = selectedBatches.length;
    if (!window.confirm(`Delete ${count} staged batch${count === 1 ? '' : 'es'}? This cannot be undone.`)) return;

    setIsLoading(true);
    setError(null);

    try {
      for (const batchId of selectedBatches) {
        const res = await fetch(`/api/upload-tool/import/batch/${batchId}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to delete batch');
        }
      }
      setSelectedBatches([]);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Error deleting batch';
      setError(errorMsg);
      console.error('[StagedBatchesPanel] Error:', errorMsg);
    } finally {
      await fetchBatches();
    }
  };

  const handleApproveClick = () => {
    setShowApprovalConfirm(true);
  };

  const handleConfirmApproval = async () => {
    setShowApprovalConfirm(false);
    setIsLoading(true);
    setError(null);

    try {
      const batchRequests = batches
        .filter(b => selectedBatches.includes(b.batchId))
        .map(b => ({ batchId: b.batchId, type: b.type }));

      const res = await fetch('/api/upload-tool/import/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchRequests }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Approval failed');
      }

      // Show success dialog
      const succeededBatches = data.approvedBatches.filter((b: any) => b.success);
      setApprovedBatches(succeededBatches);
      setShowApprovalSuccess(true);

      // Clear selection and reload
      setSelectedBatches([]);
      await fetchBatches();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Approval failed';
      setError(errorMsg);
      console.error('[StagedBatchesPanel] Error:', errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  const getSelectedBatchDetails = () => {
    return batches.filter(b => selectedBatches.includes(b.batchId));
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString();
  };

  return (
    <div className={embedded ? 'space-y-4' : 'bg-white border border-neutral-200 rounded p-6 space-y-6'}>
      {/* Header */}
      {!embedded && (
        <div>
          <h2 className="text-xl font-bold text-neutral-900">Staged Batches</h2>
          <p className="text-sm text-neutral-600 mt-1">
            Review and approve batches ready for promotion to {dbName}
          </p>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded p-4">
          <p className="text-sm text-red-700">
            <strong>Error:</strong> {error}
          </p>
        </div>
      )}

      {/* Loading State */}
      {isLoading && batches.length === 0 && (
        <div className="text-center py-8 text-neutral-500">
          <p>Loading batches...</p>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && batches.length === 0 && (
        <div className="bg-neutral-50 border border-neutral-200 rounded p-8 text-center">
          <p className="text-neutral-600">
            No pending batches found. Upload an Excel file to stage records for approval.
          </p>
        </div>
      )}

      {/* Batches Table */}
      {batches.length > 0 && (
        <>
          <div
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Delete') {
                e.preventDefault();
                handleDeleteSelected();
              }
            }}
            className="overflow-x-auto border border-neutral-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <table className="w-full">
              <thead className="bg-neutral-100 border-b border-neutral-200">
                <tr>
                  <th className="px-4 py-3 text-left w-8">
                    <input
                      type="checkbox"
                      checked={selectedBatches.length === batches.length && batches.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedBatches(batches.map(b => b.batchId));
                        } else {
                          setSelectedBatches([]);
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-neutral-900">Batch ID</th>
                  <th className="px-4 py-3 text-left font-semibold text-neutral-900">Owner</th>
                  <th className="px-4 py-3 text-left font-semibold text-neutral-900">Updated</th>
                  <th className="px-4 py-3 text-left font-semibold text-neutral-900">Type</th>
                  <th className="px-4 py-3 text-right font-semibold text-neutral-900">Records</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch, idx) => (
                  <React.Fragment key={batch.batchId}>
                    {/* Main Row */}
                    <tr
                      onClick={(e) => handleRowClick(batch.batchId, e)}
                      className={`border-b border-neutral-200 cursor-pointer select-none ${
                        selectedBatches.includes(batch.batchId)
                          ? 'bg-blue-100'
                          : 'hover:bg-neutral-50 even:bg-neutral-50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedBatches.includes(batch.batchId)}
                          onChange={() => toggleBatchSelect(batch.batchId)}
                          onClick={(e) => e.stopPropagation()}
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700">
                        {batch.batchId.substring(0, 8)}...
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-700">{batch.owner}</td>
                      <td className="px-4 py-3 text-sm text-neutral-700">
                        {formatDate(batch.updatedDate)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="bg-blue-100 text-blue-900 px-2 py-1 rounded text-xs font-medium">
                          {batch.typeDisplay}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-neutral-900">
                        {batch.recordCount.toLocaleString()}
                      </td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 justify-end">
            {onBackToUpload && (
              <button
                onClick={onBackToUpload}
                className="px-4 py-2 border border-neutral-300 rounded font-medium text-sm text-neutral-700 hover:bg-neutral-50"
              >
                Back to Upload
              </button>
            )}
            <button
              onClick={handleDeleteSelected}
              disabled={selectedBatches.length === 0 || isLoading}
              className="px-4 py-2 border border-red-300 text-red-700 rounded font-medium text-sm hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {`Delete (${selectedBatches.length})`}
            </button>
            <button
              onClick={handleApproveClick}
              disabled={selectedBatches.length === 0 || isLoading}
              className="px-4 py-2 bg-green-600 text-white rounded font-medium text-sm hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Uploading...' : `Upload (${selectedBatches.length})`}
            </button>
          </div>
        </>
      )}

      {/* Approval Confirmation Dialog */}
      {showApprovalConfirm && (
        <ApprovalConfirmationDialog
          selectedBatches={getSelectedBatchDetails()}
          onApprove={handleConfirmApproval}
          onCancel={() => setShowApprovalConfirm(false)}
          isLoading={isLoading}
        />
      )}

      {/* Approval Success Dialog */}
      {showApprovalSuccess && (
        <ApprovalSuccessDialog
          approvedBatches={approvedBatches}
          onClose={() => {
            setShowApprovalSuccess(false);
            setApprovedBatches([]);
          }}
        />
      )}
    </div>
  );
}
