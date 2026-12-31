// src/components/UploadExportPanel.tsx
import React, { useState, useEffect } from 'react';
import Button from './Button';
import LabeledSelect from './LabeledSelect';
import { RovingList } from './shared/RovingList';

type DisplayCategory = {
  code: string;
  label: string;
  groupCode: string;
  groupLabel: string;
  displayOrder: number;
};

type ExportPanelProps = {
  onExportStart: () => void;
  onExportComplete: (result: ExportResult) => void;
  onExportError: (error: string) => void;
  onDownload: (fileId: string, fileName: string) => void;
  isLoading: boolean;
};

export type ExportResult = {
  success: boolean;
  fileName: string;
  recordCount: number;
  categoryCount: number;
  fileSizeBytes: number;
  generatedAt: string;
  downloadUrl: string;
  fileId: string;
};

export default function UploadExportPanel({
  onExportStart,
  onExportComplete,
  onExportError,
  onDownload,
  isLoading,
}: ExportPanelProps) {
  const [categories, setCategories] = useState<DisplayCategory[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Fetch available display categories on mount
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        setFetchError(null);
        const res = await fetch('/api/lookups/display-categories');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setCategories(data.rows || []);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Failed to fetch categories';
        setFetchError(errorMsg);
        onExportError(errorMsg);
      }
    };
    fetchCategories();
  }, [onExportError]);

  const handleSelectCategory = (categoryCode: string) => {
    setSelectedCategories((prev) => {
      if (prev.includes(categoryCode)) {
        return prev.filter((c) => c !== categoryCode);
      }
      return [...prev, categoryCode];
    });
  };

  const handleSelectAll = () => {
    if (selectedCategories.length === categories.length) {
      setSelectedCategories([]);
    } else {
      setSelectedCategories(categories.map((c) => c.code));
    }
  };

  const handleFinish = async () => {
    if (selectedCategories.length === 0) {
      onExportError('Please select at least one display category');
      return;
    }

    onExportStart();

    try {
      const res = await fetch('/api/upload-tool/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayCategoryCodes: selectedCategories,
          exportFormat: 'xlsx',
          includeInactive: false,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const result: ExportResult = await res.json();
      onExportComplete(result);
      
      // Immediately trigger download with Save As dialog
      onDownload(result.fileId, result.fileName);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Export generation failed';
      onExportError(errorMsg);
    }
  };

  const selectedCount = selectedCategories.length;
  const totalCount = categories.length;

  return (
    <div className="bg-white rounded border border-neutral-200 p-6 flex flex-col h-full min-h-0">
      {/* Title and Description — stays fixed at top */}
      <div className="shrink-0 mb-4">
        <h2 className="text-lg font-semibold text-blue-900 mb-2">Export Configuration</h2>
        <p className="text-sm text-neutral-600">
          Select one or more display categories to export. All associated product data will be included.
        </p>
      </div>

      {fetchError && (
        <div className="shrink-0 bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700 mb-3">
          <strong>Error loading categories:</strong> {fetchError}
        </div>
      )}

      {/* Category Selection — expands and scrolls internally */}
      <div className="flex-1 min-h-0 flex flex-col mb-4">
        <div className="shrink-0 flex items-center justify-between mb-3">
          <label className="font-medium text-sm text-neutral-700">
            Display Categories ({selectedCount} of {totalCount} selected)
          </label>
          <button
            onClick={handleSelectAll}
            className="text-sm text-blue-600 hover:text-blue-700 font-medium"
          >
            {selectedCount === totalCount ? 'Deselect All' : 'Select All'}
          </button>
        </div>

        {categories.length === 0 ? (
          <div className="text-sm text-neutral-500">No categories available</div>
        ) : (
          <RovingList
            items={categories}
            getKey={(cat) => cat.code}
            getSearchText={(cat) => `${cat.code} ${cat.label}`}
            selectedKey={selectedCategories.length === 1 ? selectedCategories[0] : undefined}
            onSelect={(cat) => handleSelectCategory(cat.code)}
            renderItem={(cat, state) => (
              <>
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(cat.code)}
                  onChange={() => handleSelectCategory(cat.code)}
                  className="w-4 h-4"
                  onClick={(e) => e.stopPropagation()}
                />
                <span className="text-sm font-medium text-blue-600">
                  {cat.code}
                </span>
                <span className="text-sm text-neutral-600">{cat.label}</span>
              </>
            )}
            itemClassName={(cat, state) =>
              `flex items-center gap-2 cursor-pointer p-2 rounded transition-colors ${
                state.focused ? 'bg-blue-100 ring-2 ring-blue-400' : 'hover:bg-white'
              } ${selectedCategories.includes(cat.code) ? 'bg-blue-50' : ''}`
            }
            idPrefix="cat"
            ariaLabel="Display Categories"
            scrollBlock="nearest"
            className="flex-1 min-h-0 overflow-y-auto border border-neutral-200 rounded bg-neutral-50 p-2"
          />
        )}
      </div>

      {/* Export Format — stays fixed above buttons */}
      <div className="shrink-0 mb-4">
        <label className="block text-sm font-medium text-neutral-700 mb-2">Export Format</label>
        <div className="flex items-center gap-2 text-sm text-neutral-600">
          <span>✓ Excel (.xlsx)</span>
        </div>
      </div>

      {/* Action Buttons — stays fixed at bottom */}
      <div className="shrink-0 flex gap-3 pt-4 border-t">
        <Button
          variant="primary"
          onClick={handleFinish}
          disabled={isLoading || selectedCategories.length === 0}
          className="flex-1"
        >
          {isLoading ? 'Finishing...' : 'Finish'}
        </Button>
      </div>
    </div>
  );
}
