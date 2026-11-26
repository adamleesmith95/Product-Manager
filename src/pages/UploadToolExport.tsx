// src/pages/UploadToolExport.tsx
import React, { useState } from 'react';
import UploadExportPanel, { ExportResult } from '../components/UploadExportPanel';
import ExportPreview from '../components/ExportPreview';

export default function UploadToolExport() {
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExportStart = () => {
    setIsLoading(true);
    setError(null);
  };

  const handleExportComplete = (result: ExportResult) => {
    setExportResult(result);
    setIsLoading(false);
  };

  const handleExportError = (errorMsg: string) => {
    setError(errorMsg);
    setIsLoading(false);
  };

  const handleDownload = async (fileId: string, fileName: string) => {
    try {
      const res = await fetch(`/api/upload-tool/export/file/${fileId}`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Download failed';
      setError(errorMsg);
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Header */}
      <div className="shrink-0 pb-4">
        <h1 className="text-2xl font-bold text-blue-900">Upload Tool Export</h1>
        <p className="text-sm text-neutral-600 mt-1">
          Export product data, pricing, and components for selected display categories.
        </p>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="shrink-0 bg-red-50 border border-red-300 rounded p-4 text-red-700 text-sm flex items-start gap-3 mb-4">
          <span className="text-lg">⚠</span>
          <div>
            <p className="font-semibold">Export Error</p>
            <p>{error}</p>
          </div>
          <button
            onClick={() => setError(null)}
            className="ml-auto text-red-700 hover:text-red-900 font-semibold text-lg leading-none"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Content Grid — expands to fill remaining space */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 min-h-0">
        {/* Export Configuration Panel */}
        <div className="min-h-0">
          <UploadExportPanel
            onExportStart={handleExportStart}
            onExportComplete={handleExportComplete}
            onExportError={handleExportError}
          />
        </div>

        {/* Export Preview Panel */}
        <div className="min-h-0">
          <ExportPreview
            result={exportResult}
            onDownload={handleDownload}
            isLoading={isLoading}
          />
        </div>
      </div>

      {/* Footer Info */}
      <div className="shrink-0 bg-neutral-50 border border-neutral-200 rounded p-4 text-xs text-neutral-600 mt-4">
        <p>
          <strong>System Information:</strong> Product Manager Upload Tool (PMUT) | System Code: 181 |
          Function Code: 7786
        </p>
      </div>
    </div>
  );
}
