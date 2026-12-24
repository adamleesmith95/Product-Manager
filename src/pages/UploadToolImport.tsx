import React, { useState, useEffect, useRef } from 'react';
import UploadPanel from '../components/UploadPanel';
import ImportReviewTabs, { ImportIssue, ReviewTab } from '../components/ImportReviewTabs';

type TypeBreakdown = Record<string, number>;
type SelectedBatch = { batchId: string; type: string };

// Staging-table column -> label used by the original UploadTool grid, in display order.
const GRID_COLUMNS: { key: string; label: string }[] = [
  { key: 'product_header_code', label: 'PHC' },
  { key: 'product_header_description', label: 'PHC Description' },
  { key: 'display_order', label: 'Display Order' },
  { key: 'display_category', label: 'Display Category' },
  { key: 'product_code', label: 'Component' },
  { key: 'product_description', label: 'Component Description' },
  { key: 'effective_date', label: 'Effective Date' },
  { key: 'expiration_date', label: 'Expiration Date' },
  { key: 'master_season_description', label: 'Master Season' },
  { key: 'season_code', label: 'Season Code' },
  { key: 'season_description', label: 'Season Description' },
  { key: 'location_code', label: 'Location Code' },
  { key: 'location_description', label: 'Location Description' },
  { key: 'price', label: 'Price' },
  { key: 'product_header_active_ind', label: 'Active Indicator' },
  { key: 'price_allocation_ind', label: 'Price Allocation Indicator' },
  { key: 'discount_allocation_ind', label: 'Discount Allocation Indicator' },
  { key: 'commission_allocation_ind', label: 'Commission Allocation Indicator' },
];

const DATE_KEYS = new Set(['effective_date', 'expiration_date']);

const formatCell = (key: string, value: unknown) => {
  if (value === undefined || value === null) return '';
  const text = String(value);
  const iso = DATE_KEYS.has(key) ? text.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return iso ? `${iso[2]}/${iso[3]}/${iso[1]}` : text;
};

type ValidationResults = {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  recordCount: number;
  typeBreakdown: TypeBreakdown;
  errors: ImportIssue[];
  warnings: ImportIssue[];
};

const TYPE_NAMES: Record<string, string> = {
  S: 'Season',
  D: 'Date-range',
  LS: 'Season+Loc',
  LD: 'Date+Loc',
};

async function postFile(url: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(url, { method: 'POST', body: formData });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Request failed');
  return data;
}

export default function UploadToolImport() {
  const [currentDb, setCurrentDb] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<ValidationResults | null>(null);
  const [columnLabels, setColumnLabels] = useState<Record<string, string>>({});
  const [selectedBatches, setSelectedBatches] = useState<SelectedBatch[]>([]);
  const [batchRows, setBatchRows] = useState<Record<string, unknown>[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ReviewTab>('staged');
  const [refreshKey, setRefreshKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/db-server')
      .then((r) => r.json())
      .then((data) => setCurrentDb(data.serverKey))
      .catch((err) => console.error('Failed to fetch current DB:', err));
  }, []);

  const selectedKey = selectedBatches.map((b) => b.batchId).join(',');

  // Top grid follows whichever staged batch rows are selected
  useEffect(() => {
    if (selectedBatches.length === 0) {
      setBatchRows([]);
      return;
    }

    let cancelled = false;
    Promise.all(
      selectedBatches.map((b) =>
        fetch(`/api/upload-tool/import/batch/${b.batchId}?type=${b.type}`).then((r) => r.json())
      )
    )
      .then((results) => {
        if (cancelled) return;
        setBatchRows(results.flatMap((res) => (res.success ? res.rows : [])));
      })
      .catch((err) => console.error('Failed to load batch rows:', err));

    return () => {
      cancelled = true;
    };
  }, [selectedKey]);

  const gridColumns = GRID_COLUMNS.filter(({ key }) =>
    batchRows.some((row) => row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '')
  );

  const clearFile = () => {
    setFile(null);
    setValidation(null);
  };

  const handleFileSelect = async (selectedFile: File) => {
    setError(null);
    setNotice(null);
    setIsLoading(true);
    clearFile();

    try {
      const results: ValidationResults = await postFile('/api/upload-tool/import/validate', selectedFile);
      const preview = await postFile('/api/upload-tool/import/preview', selectedFile);

      setFile(selectedFile);
      setValidation(results);
      setColumnLabels(preview.columnLabels);
      setActiveTab(results.errorCount > 0 ? 'errors' : results.warningCount > 0 ? 'warnings' : 'staged');

      // Valid files are staged immediately; files with errors are not
      if (results.valid) {
        await postFile('/api/upload-tool/import/stage', selectedFile);
        setNotice(`Staged ${results.recordCount} records from ${selectedFile.name}.`);
        setRefreshKey((k) => k + 1);
        setActiveTab('staged');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsLoading(false);
    }
  };

  const typeBreakdown = validation?.typeBreakdown ?? {};

  return (
    <div className="h-full flex flex-col min-h-0 gap-3">
      {/* Header: title, file, and rundown of the file */}
      <div className="shrink-0 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div>
          <h1 className="text-2xl font-bold text-blue-900">Upload Tool Import</h1>
          <p className="text-xs text-neutral-600">
            Target database: <strong>{currentDb ?? '...'}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) handleFileSelect(selected);
              e.target.value = '';
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            className="px-3 py-1.5 border border-neutral-300 rounded text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            {file ? 'Choose Different File' : 'Select File'}
          </button>
          {file && <span className="text-sm text-neutral-700">{file.name}</span>}
          {isLoading && <span className="text-sm text-neutral-500">Working...</span>}
        </div>

        {validation && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="bg-white border border-blue-200 rounded-full px-3 py-1 text-blue-900">
              Records: <strong>{validation.recordCount.toLocaleString()}</strong>
            </span>
            {Object.entries(typeBreakdown).map(
              ([type, count]) =>
                count > 0 && (
                  <span key={type} className="bg-white border border-blue-200 rounded-full px-3 py-1 text-blue-900">
                    {TYPE_NAMES[type] ?? type}: <strong>{count.toLocaleString()}</strong>
                  </span>
                )
            )}
            <span
              className={`rounded-full px-3 py-1 font-semibold ${
                validation.valid ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'
              }`}
            >
              {validation.valid ? 'Valid' : 'Invalid'}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="shrink-0 bg-red-50 border border-red-200 rounded px-3 py-2 text-sm text-red-700">
          <strong>Error:</strong> {error}
        </div>
      )}
      {notice && (
        <div className="shrink-0 bg-green-50 border border-green-200 rounded px-3 py-2 text-sm text-green-800">
          {notice}
        </div>
      )}

      {/* Rows of the selected staged batch(es) */}
      <div
        className={`flex-[3] min-h-0 ${
          selectedBatches.length === 0 ? '' : 'overflow-auto border border-neutral-300 rounded bg-white'
        }`}
      >
        {selectedBatches.length === 0 ? (
          <UploadPanel onFileSelect={handleFileSelect} isLoading={isLoading} currentDb={currentDb} />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-neutral-100 sticky top-0 z-10">
              <tr>
                <th className="px-2 py-2 w-10 border-b border-r border-neutral-300" />
                {gridColumns.map((col) => (
                  <th
                    key={col.key}
                    className="text-left px-3 py-2 font-semibold text-neutral-900 whitespace-nowrap border-b border-r border-neutral-300"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {batchRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-blue-50">
                  <td className="px-2 py-1.5 text-neutral-500 border-b border-r border-neutral-200">{idx + 1}</td>
                  {gridColumns.map((col) => (
                    <td
                      key={col.key}
                      className="px-3 py-1.5 text-neutral-800 whitespace-nowrap border-b border-r border-neutral-200"
                    >
                      {formatCell(col.key, row[col.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Errors / Warnings / Staged Batches */}
      <div className="flex-[2] min-h-0">
        <ImportReviewTabs
          errors={validation?.errors ?? []}
          warnings={validation?.warnings ?? []}
          columnLabels={columnLabels}
          refreshKey={refreshKey}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onSelectionChange={setSelectedBatches}
        />
      </div>
    </div>
  );
}
