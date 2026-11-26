// src/pages/UploadToolImport.tsx
import React from 'react';

export default function UploadToolImport() {
  return (
    <div className="h-full flex flex-col gap-6 overflow-y-auto">
      <div>
        <h1 className="text-2xl font-bold text-blue-900">Upload Tool Import</h1>
        <p className="text-sm text-neutral-600 mt-1">
          Import product data, pricing, and components from Excel files.
        </p>
      </div>

      <div className="bg-white border border-neutral-200 rounded p-6">
        <div className="text-center space-y-4">
          <div className="inline-block bg-blue-100 p-4 rounded-full">
            <svg className="w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 6v6m0 0v6m0-6h6m0 0h6m0-6v6m0 0v6"
              />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-neutral-900">Import Functionality Coming Soon</h2>
          <p className="text-sm text-neutral-600 max-w-md">
            The import feature is currently being developed. This will allow you to upload Excel files
            and import product data with validation, batch approval, and audit logging.
          </p>
          <p className="text-xs text-neutral-500">
            Export functionality is available now. Check back soon for import capabilities.
          </p>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded p-4 text-sm text-blue-700">
        <p>
          <strong>System Information:</strong> Product Manager Upload Tool (PMUT) | System Code: 181 |
          Function Code: 7786
        </p>
      </div>
    </div>
  );
}
