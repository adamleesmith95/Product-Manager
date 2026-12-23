import React from 'react';
import StagedBatchesPanel from './StagedBatchesPanel';

export interface ImportIssue {
  rowIndex: number;
  column: string;
  message: string;
}

interface ImportReviewTabsProps {
  errors: ImportIssue[];
  warnings: ImportIssue[];
  columnLabels: Record<string, string>;
  refreshKey: number;
  activeTab: ReviewTab;
  onTabChange: (tab: ReviewTab) => void;
  onSelectionChange?: (selected: { batchId: string; type: string }[]) => void;
}

export type ReviewTab = 'errors' | 'warnings' | 'staged';

function IssueTable({
  issues,
  columnLabels,
  emptyText,
}: {
  issues: ImportIssue[];
  columnLabels: Record<string, string>;
  emptyText: string;
}) {
  if (issues.length === 0) {
    return <div className="text-center py-6 text-sm text-neutral-500">{emptyText}</div>;
  }

  return (
    <table className="w-full text-sm">
      <thead className="bg-neutral-100 border-b border-neutral-200 sticky top-0">
        <tr>
          <th className="text-left px-3 py-2 font-semibold text-neutral-900 w-20">Row #</th>
          <th className="text-left px-3 py-2 font-semibold text-neutral-900 w-56">Column</th>
          <th className="text-left px-3 py-2 font-semibold text-neutral-900">Message</th>
        </tr>
      </thead>
      <tbody>
        {issues.map((issue, idx) => (
          <tr key={idx} className="border-b border-neutral-200 hover:bg-neutral-50">
            <td className="px-3 py-2 font-mono text-neutral-700">{issue.rowIndex}</td>
            <td className="px-3 py-2 text-neutral-700">{columnLabels[issue.column] ?? issue.column}</td>
            <td className="px-3 py-2 text-neutral-700">{issue.message}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function ImportReviewTabs({
  errors,
  warnings,
  columnLabels,
  refreshKey,
  activeTab,
  onTabChange,
  onSelectionChange,
}: ImportReviewTabsProps) {
  const tabClass = (tab: ReviewTab) =>
    `px-4 py-2 text-sm font-medium border border-b-0 rounded-t transition ${
      activeTab === tab
        ? 'bg-white text-blue-900 border-neutral-300'
        : 'bg-neutral-100 text-neutral-600 border-transparent hover:text-neutral-900'
    }`;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 flex gap-1 border-b border-neutral-300">
        <button className={tabClass('errors')} onClick={() => onTabChange('errors')}>
          Errors ({errors.length})
        </button>
        <button className={tabClass('warnings')} onClick={() => onTabChange('warnings')}>
          Warnings ({warnings.length})
        </button>
        <button className={tabClass('staged')} onClick={() => onTabChange('staged')}>
          Staged Batches
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-auto border border-t-0 border-neutral-300 rounded-b bg-white p-2">
        {activeTab === 'errors' && (
          <IssueTable issues={errors} columnLabels={columnLabels} emptyText="No errors found" />
        )}
        {activeTab === 'warnings' && (
          <IssueTable issues={warnings} columnLabels={columnLabels} emptyText="No warnings found" />
        )}
        <div className={activeTab === 'staged' ? '' : 'hidden'}>
          <StagedBatchesPanel embedded refreshKey={refreshKey} onSelectionChange={onSelectionChange} />
        </div>
      </div>
    </div>
  );
}
