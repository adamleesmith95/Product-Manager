// src/pages/UploadToolExport.tsx
import React, { useEffect, useState } from 'react';
import SearchCriteriaPanel from '../components/SearchCriteriaPanel';

// Extend Window interface for File System Access API
declare global {
  interface Window {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: Array<{
        description?: string;
        accept?: Record<string, string[]>;
      }>;
    }) => Promise<any>;
  }
}

export default function UploadToolExport() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentDb, setCurrentDb] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/db-server')
      .then((r) => r.json())
      .then((data) => setCurrentDb(data.serverKey))
      .catch((err) => console.error('Failed to fetch current DB:', err));
  }, []);

  const handleExportStart = () => {
    setIsLoading(true);
    setError(null);
  };

  const handleExportComplete = () => {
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

      // Try File System Access API first (shows native Save As dialog)
      if ('showSaveFilePicker' in window) {
        try {
          console.log('[UploadTool] Attempting to open Save As dialog via File System Access API');
          const fileHandle = await (window as any).showSaveFilePicker({
            suggestedName: fileName,
            types: [
              {
                description: 'Excel Files',
                accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] },
              },
            ],
          });

          console.log('[UploadTool] Save As dialog accepted, writing file...');
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          console.log('[UploadTool] File saved successfully via File System Access API');
        } catch (err: any) {
          if (err.name === 'AbortError') {
            console.log('[UploadTool] User cancelled Save As dialog');
            setError('Download cancelled');
            return;
          }
          console.warn('[UploadTool] File System Access API failed, falling back to default download:', err.message);
          fallbackDownload(blob, fileName);
        }
      } else {
        console.log('[UploadTool] File System Access API not available, using fallback download');
        fallbackDownload(blob, fileName);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Download failed';
      console.error('[UploadTool] Download error:', errorMsg);
      setError(errorMsg);
    }
  };

  const fallbackDownload = (blob: Blob, fileName: string) => {
    console.log('[UploadTool] Using fallback download mechanism');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Header */}
      <div className="shrink-0 pb-4">
        <h1 className="text-2xl font-bold text-blue-900">Upload Tool Export</h1>
        <p className="text-xs text-neutral-600">
          Target database: <strong>{currentDb ?? '...'}</strong>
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

      {/* Main Content — Single Panel */}
      <div className="flex-1 min-h-0">
        <SearchCriteriaPanel
          onExportStart={handleExportStart}
          onExportComplete={handleExportComplete}
          onExportError={handleExportError}
          onDownload={handleDownload}
          isLoading={isLoading}
        />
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
