import React, { useState } from 'react';

interface ValidationError {
  rowIndex: number;
  column: string;
  message: string;
  severity?: 'error' | 'warning';
}

interface ValidationResultsProps {
  validationResults: {
    valid: boolean;
    errorCount: number;
    warningCount: number;
    recordCount: number;
    typeBreakdown: { S: number; D: number; LS: number; LD: number };
    errors: ValidationError[];
    warnings: ValidationError[];
  };
  onProceed: () => void;
  onBack: () => void;
  isLoading: boolean;
}

export default function ValidationResultsPanel({
  validationResults,
  onProceed,
  onBack,
  isLoading,
}: ValidationResultsProps) {
  const [activeTab, setActiveTab] = useState<'errors' | 'warnings'>('errors');
  const [sortColumn, setSortColumn] = useState<'row' | 'column' | 'message'>('row');
  const [sortAsc, setSortAsc] = useState(true);

  const getTypeDisplayName = (type: string) => {
    const names = { S: 'Season', D: 'Date-range', LS: 'Season+Loc', LD: 'Date+Loc' };
    return names[type as keyof typeof names] || type;
  };

  const displayErrors =
    activeTab === 'errors' ? validationResults.errors : validationResults.warnings;

  const sortedErrors = [...displayErrors].sort((a, b) => {
    let aVal: any = a[sortColumn];
    let bVal: any = b[sortColumn];

    if (typeof aVal === 'string') aVal = aVal.toLowerCase();
    if (typeof bVal === 'string') bVal = bVal.toLowerCase();

    if (aVal < bVal) return sortAsc ? -1 : 1;
    if (aVal > bVal) return sortAsc ? 1 : -1;
    return 0;
  });

  const handleSort = (col: 'row' | 'column' | 'message') => {
    if (sortColumn === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortColumn(col);
      setSortAsc(true);
    }
  };

  return (
    <div className="bg-white border border-neutral-200 rounded p-6 space-y-6">
      {/* Summary */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded p-4">
        <div className="flex justify-between items-start">
          <div>
            <h3 className="font-semibold text-blue-900 mb-3">Validation Results</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-blue-700">
                  <strong>Total Records:</strong> {validationResults.recordCount}
                </p>
                <p className="text-red-700 mt-1">
                  <strong>Errors:</strong> {validationResults.errorCount}
                </p>
                <p className="text-yellow-700 mt-1">
                  <strong>Warnings:</strong> {validationResults.warningCount}
                </p>
              </div>
              <div>
                <p className="text-sm text-blue-900">
                  <strong>Type Breakdown:</strong>
                </p>
                <div className="flex gap-2 mt-1 flex-wrap">
                  {Object.entries(validationResults.typeBreakdown).map(([type, count]) => (
                    count > 0 && (
                      <span
                        key={type}
                        className="bg-white border border-blue-200 rounded px-2 py-1 text-xs text-blue-800"
                      >
                        {type}: <strong>{count}</strong>
                      </span>
                    )
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className={`text-center px-4 py-2 rounded-lg ${
            validationResults.valid 
              ? 'bg-green-100 border border-green-300' 
              : 'bg-red-100 border border-red-300'
          }`}>
            <p className={`text-sm font-semibold ${
              validationResults.valid ? 'text-green-900' : 'text-red-900'
            }`}>
              {validationResults.valid ? '✓ Valid' : '✗ Invalid'}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-neutral-200">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('errors')}
            className={`pb-3 px-2 font-medium text-sm border-b-2 transition ${
              activeTab === 'errors'
                ? 'border-red-500 text-red-700'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Errors ({validationResults.errorCount})
          </button>
          <button
            onClick={() => setActiveTab('warnings')}
            className={`pb-3 px-2 font-medium text-sm border-b-2 transition ${
              activeTab === 'warnings'
                ? 'border-yellow-500 text-yellow-700'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Warnings ({validationResults.warningCount})
          </button>
        </div>
      </div>

      {/* Error/Warning Table */}
      <div className="overflow-x-auto">
        {displayErrors.length === 0 ? (
          <div className="text-center py-8 text-neutral-500">
            {activeTab === 'errors' ? 'No errors found' : 'No warnings found'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="text-left px-4 py-3 font-semibold text-neutral-900">
                  <button
                    onClick={() => handleSort('row')}
                    className="flex items-center gap-1 hover:text-blue-600"
                  >
                    Row #
                    {sortColumn === 'row' && (
                      <span>{sortAsc ? '↑' : '↓'}</span>
                    )}
                  </button>
                </th>
                <th className="text-left px-4 py-3 font-semibold text-neutral-900">
                  <button
                    onClick={() => handleSort('column')}
                    className="flex items-center gap-1 hover:text-blue-600"
                  >
                    Column
                    {sortColumn === 'column' && (
                      <span>{sortAsc ? '↑' : '↓'}</span>
                    )}
                  </button>
                </th>
                <th className="text-left px-4 py-3 font-semibold text-neutral-900">
                  <button
                    onClick={() => handleSort('message')}
                    className="flex items-center gap-1 hover:text-blue-600"
                  >
                    Message
                    {sortColumn === 'message' && (
                      <span>{sortAsc ? '↑' : '↓'}</span>
                    )}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedErrors.map((error, idx) => (
                <tr key={idx} className="border-b border-neutral-200 hover:bg-neutral-50">
                  <td className="px-4 py-3 font-mono text-neutral-700">{error.rowIndex}</td>
                  <td className="px-4 py-3 font-mono text-neutral-700">{error.column}</td>
                  <td className="px-4 py-3 text-neutral-700">{error.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Information */}
      <div className="bg-blue-50 border border-blue-200 rounded p-4 text-sm text-blue-900">
        {validationResults.valid ? (
          <p>
            ✓ <strong>All validations passed!</strong> You can proceed to review the data before staging records.
          </p>
        ) : (
          <p>
            ✗ <strong>Validation failed.</strong> Please fix the errors listed above and try again. Warnings do not block import.
          </p>
        )}
      </div>

      {/* Buttons */}
      <div className="flex gap-3 justify-end">
        <button
          onClick={onBack}
          disabled={isLoading}
          className="px-4 py-2 border border-neutral-300 rounded font-medium text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          Back
        </button>
        <button
          onClick={onProceed}
          disabled={!validationResults.valid || isLoading}
          className="px-4 py-2 bg-blue-600 text-white rounded font-medium text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Loading...' : 'Review Data'}
        </button>
      </div>
    </div>
  );
}
