import React from 'react';

interface PreviewPanelProps {
  previewData: any[];
  typeBreakdown: Record<string, number>;
  onStage: () => void;
  onBack: () => void;
  isLoading: boolean;
}

const COLUMNS = [
  'product_header_code',
  'product_component_code',
  'effective_date',
  'expiration_date',
  'master_pricing_season_code',
  'location_code',
  'cost_amount',
  'cost_per_unit',
  'list_price',
  'list_price_per_unit',
  'wholesale_price',
  'wholesale_price_per_unit',
  'retail_price',
  'retail_price_per_unit',
  'discount_price',
  'discount_price_per_unit',
  'margin_percent',
  'active_indicator',
  'comments',
];

export default function PreviewPanel({
  previewData,
  typeBreakdown,
  onStage,
  onBack,
  isLoading,
}: PreviewPanelProps) {
  const getTypeDisplayName = (type: string) => {
    const names = { S: 'Season', D: 'Date-range', LS: 'Season+Loc', LD: 'Date+Loc' };
    return names[type] || type;
  };

  const totalRecords = Object.values(typeBreakdown).reduce((a, b) => a + b, 0);
  const recordsShown = previewData.length;

  return (
    <div className="bg-white border border-neutral-200 rounded p-6 space-y-6">
      {/* Summary */}
      <div className="bg-blue-50 border border-blue-200 rounded p-4">
        <div className="space-y-3">
          <p className="text-sm text-blue-900">
            <strong>Showing {recordsShown.toLocaleString()} of {totalRecords.toLocaleString()} records</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(typeBreakdown).map(([type, count]) => (
              count > 0 && (
                <span
                  key={type}
                  className="bg-white border border-blue-300 rounded-full px-3 py-1 text-xs font-medium text-blue-900"
                >
                  {getTypeDisplayName(type)}: <strong>{count.toLocaleString()}</strong>
                </span>
              )
            ))}
          </div>
        </div>
      </div>

      {/* Information */}
      <div className="bg-amber-50 border border-amber-200 rounded p-4 text-sm text-amber-900">
        <p>
          ℹ️ Showing first {recordsShown} records for preview. All records will be validated and staged.
        </p>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto border border-neutral-200 rounded">
        <table className="w-full text-xs">
          <thead className="bg-neutral-100 border-b border-neutral-200 sticky top-0">
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col}
                  className="text-left px-3 py-2 font-semibold text-neutral-900 whitespace-nowrap"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewData.map((row, idx) => (
              <tr
                key={idx}
                className="border-b border-neutral-200 hover:bg-neutral-50 even:bg-neutral-50"
              >
                {COLUMNS.map((col) => (
                  <td key={col} className="px-3 py-2 text-neutral-700 font-mono text-xs whitespace-nowrap">
                    {row[col] !== undefined && row[col] !== null
                      ? String(row[col])
                      : '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Instructions */}
      <div className="bg-neutral-50 border border-neutral-200 rounded p-4 text-sm text-neutral-700">
        <p>
          <strong>Next Step:</strong> Review the data above. If everything looks correct, click "Stage Records" to stage the records in the database for approval.
        </p>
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
          onClick={onStage}
          disabled={isLoading}
          className="px-4 py-2 bg-blue-600 text-white rounded font-medium text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Staging...' : 'Stage Records'}
        </button>
      </div>
    </div>
  );
}
