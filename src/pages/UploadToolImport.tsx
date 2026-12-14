import React, { useState, useEffect, useRef } from 'react';
import UploadPanel from '../components/UploadPanel';
import ConfirmationDialog from '../components/ConfirmationDialog';
import ImportReviewTabs, { ImportIssue, ReviewTab } from '../components/ImportReviewTabs';

type TypeBreakdown = Record<string, number>;
type PreviewColumn = { key: string; label: string };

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
  const [columns, setColumns] = useState<PreviewColumn[]>([]);
  const [columnLabels, setColumnLabels] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [activeTab, setActiveTab] = useState<ReviewTab>('staged');
  const [refreshKey, setRefreshKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/db-server')
      .then((r) => r.json())
      .then((data) => setCurrentDb(data.serverKey))
      .catch((err) => console.error('Failed to fetch current DB:', err));
  }, []);

  const clearFile = () => {
    setFile(null);
    setValidation(null);
    setColumns([]);
    setRows([]);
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
      setColumns(preview.columns);
      setColumnLabels(preview.columnLabels);
      setRows(preview.preview);
      setActiveTab(results.errorCount > 0 ? 'errors' : results.warningCount > 0 ? 'warnings' : 'staged');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmUpload = async () => {
    if (!file) return;
    setShowConfirmation(false);
    setError(null);
    setIsLoading(true);

    try {
      await postFile('/api/upload-tool/import/stage', file);
      setNotice(`Staged ${validation?.recordCount ?? 0} records from ${file.name}.`);
      clearFile();
      setRefreshKey((k) => k + 1);
      setActiveTab('staged');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Staging failed');
    } finally {
      setIsLoading(false);
    }
  };

  const canUpload = !!file && !!validation?.valid && !isLoading;
  const typeBreakdown = validation?.typeBreakdown ?? {};

  return (
    <div className="h-full flex flex-col min-h-0 gap-3 p-4">
      {/* Header: title, file, and rundown of the file */}
      <div className="shrink-0 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div>
          <h1 className="text-xl font-bold text-blue-900">Upload Tool Import</h1>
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

      {/* File contents grid */}
      <div className="flex-[3] min-h-0 overflow-auto border border-neutral-300 rounded bg-white">
        {!file ? (
          <div className="p-4">
            <UploadPanel onFileSelect={handleFileSelect} isLoading={isLoading} currentDb={currentDb} />
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-neutral-100 sticky top-0 z-10">
              <tr>
                <th className="px-2 py-2 w-10 border-b border-r border-neutral-300" />
                {columns.map((col) => (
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
              {rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-blue-50">
                  <td className="px-2 py-1.5 text-neutral-500 border-b border-r border-neutral-200">{idx + 1}</td>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className="px-3 py-1.5 text-neutral-800 whitespace-nowrap border-b border-r border-neutral-200"
                    >
                      {row[col.key] !== undefined && row[col.key] !== null ? String(row[col.key]) : ''}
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
        />
      </div>

      <div className="shrink-0 flex justify-end">
        <button
          onClick={() => setShowConfirmation(true)}
          disabled={!canUpload}
          className="px-8 py-2 bg-blue-600 text-white rounded font-medium text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Working...' : 'Stage'}
        </button>
      </div>

      {showConfirmation && validation && (
        <ConfirmationDialog
          typeBreakdown={typeBreakdown}
          recordTotal={Object.values(typeBreakdown).reduce((a, b) => a + b, 0)}
          onConfirm={handleConfirmUpload}
          onCancel={() => setShowConfirmation(false)}
          isLoading={isLoading}
        />
      )}
    </div>
  );
}
