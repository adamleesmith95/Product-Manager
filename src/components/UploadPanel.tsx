import React, { useRef } from 'react';

interface UploadPanelProps {
  onFileSelect: (file: File) => void;
  isLoading: boolean;
  currentDb: string | null;
  error?: string | null;
}

export default function UploadPanel({ onFileSelect, isLoading, currentDb }: UploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragOverRef = useRef<HTMLDivElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragOverRef.current) {
      dragOverRef.current.classList.add('border-blue-500', 'bg-blue-50');
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragOverRef.current) {
      dragOverRef.current.classList.remove('border-blue-500', 'bg-blue-50');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragOverRef.current) {
      dragOverRef.current.classList.remove('border-blue-500', 'bg-blue-50');
    }

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        onFileSelect(file);
      } else {
        alert('Please select an .xlsx file');
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFileSelect(e.target.files[0]);
    }
  };

  const handleClick = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="bg-white border border-neutral-200 rounded p-8 space-y-6">
      {/* Drag Drop Area */}
      <div
        ref={dragOverRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
        className="border-2 border-dashed border-neutral-300 rounded-lg p-12 text-center cursor-pointer transition-colors hover:border-blue-400 hover:bg-blue-50"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          onChange={handleFileInputChange}
          disabled={isLoading}
          className="hidden"
        />

        <svg className="w-12 h-12 mx-auto text-neutral-400 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3v-6" />
        </svg>

        <h3 className="text-lg font-semibold text-neutral-900 mb-1">
          {isLoading ? 'Processing...' : 'Drag and drop your Excel file here'}
        </h3>
        <p className="text-sm text-neutral-600 mb-4">
          or click to browse
        </p>
        <p className="text-xs text-neutral-500">
          Supported format: .xlsx (19-column PMUT export format)
        </p>
      </div>

      {/* Instructions */}
      <div className="bg-neutral-50 border border-neutral-200 rounded p-4 space-y-2">
        <h4 className="text-sm font-semibold text-neutral-900">File Requirements:</h4>
        <ul className="text-xs text-neutral-700 space-y-1 ml-4 list-disc">
          <li>Excel file format (.xlsx only)</li>
          <li>Must contain exactly 19 columns (PMUT export format)</li>
          <li>First row must be header row with column names</li>
          <li>Data rows must start from row 2</li>
          <li>PHC and Component codes are required</li>
          <li>Must have pricing data for one or more pricing types (Season, Date-range, Season+Location, Date+Location)</li>
        </ul>
      </div>

      {/* Database Info */}
      <div className="bg-blue-50 border border-blue-200 rounded p-4">
        <p className="text-xs text-blue-900">
          <strong>Import Target:</strong> <span className="font-mono">{currentDb || '...'}</span>
        </p>
        <p className="text-xs text-blue-700 mt-2">
          Records will be staged in the "{currentDb}" database. To import to a different database, switch using the selector in the bottom-left corner of the page.
        </p>
      </div>
    </div>
  );
}
