// src/components/ExportPreview.tsx
import React from 'react';
import Button from './Button';
import type { ExportResult } from './UploadExportPanel';

type ExportPreviewProps = {
  result: ExportResult | null;
  onDownload: (fileId: string, fileName: string) => void;
  isLoading: boolean;
};

export default function ExportPreview({
  result,
  onDownload,
  isLoading,
}: ExportPreviewProps) {
  if (isLoading) {
    return (
      <div className="bg-white rounded border border-neutral-200 p-6 flex flex-col items-center justify-center min-h-96">
        <div className="text-center space-y-4">
          <div className="inline-block">
            <svg className="w-8 h-8 text-blue-600 animate-spin" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
          <div>
            <p className="font-medium text-neutral-700">Generating export...</p>
            <p className="text-sm text-neutral-500">Please wait while we prepare your Excel file</p>
          </div>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="bg-white rounded border border-neutral-200 p-6 text-center">
        <p className="text-neutral-600">
          Generate an export above to see a preview and download options here.
        </p>
      </div>
    );
  }

  const fileSizeKB = (result.fileSizeBytes / 1024).toFixed(2);
  const generatedDate = new Date(result.generatedAt).toLocaleString();

  return (
    <div className="bg-white rounded border border-neutral-200 p-6 space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-blue-900 mb-2">Export Ready for Download</h2>
        <div className="bg-green-50 border border-green-200 rounded p-3 text-sm text-green-700">
          ✓ Export successfully generated and ready to download
        </div>
      </div>

      {/* Metadata */}
      <div className="grid grid-cols-2 gap-4 bg-neutral-50 p-4 rounded border border-neutral-200">
        <div>
          <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">File Name</p>
          <p className="text-sm font-mono text-neutral-900 mt-1">{result.fileName}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">File Size</p>
          <p className="text-sm text-neutral-900 mt-1">{fileSizeKB} KB</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">Generated At</p>
          <p className="text-sm text-neutral-900 mt-1">{generatedDate}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">Total Records</p>
          <p className="text-sm text-neutral-900 mt-1">
            {result.recordCount.toLocaleString()} products
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">Categories</p>
          <p className="text-sm text-neutral-900 mt-1">{result.categoryCount} selected</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">Status</p>
          <p className="text-sm text-green-700 font-medium mt-1">Ready</p>
        </div>
      </div>

      {/* File Contents Info */}
      <div>
        <h3 className="font-medium text-neutral-700 mb-2">File Contents</h3>
        <ul className="text-sm text-neutral-600 space-y-1 ml-4">
          <li>• <strong>Categories Sheet:</strong> Display category metadata and product counts</li>
          <li>• <strong>Products Sheet:</strong> Product headers, components, pricing, and location data</li>
          <li>• <strong>Metadata Sheet:</strong> Export information and system details</li>
        </ul>
      </div>

      {/* Download Button */}
      <div className="flex gap-3 pt-4 border-t">
        <Button
          onClick={() => onDownload(result.fileId, result.fileName)}
          className="flex-1"
        >
          ⬇ Download Excel File
        </Button>
      </div>

      {/* Additional Info */}
      <div className="bg-blue-50 border border-blue-200 rounded p-3 text-sm text-blue-700">
        <p>
          <strong>System Code:</strong> 181 (PMUT) | <strong>Function Code:</strong> 7786
        </p>
      </div>
    </div>
  );
}
