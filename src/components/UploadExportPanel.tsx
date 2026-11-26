// src/components/UploadExportPanel.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from './Button';
import LabeledSelect from './LabeledSelect';
import { withNavTs } from '../utils/navInterop';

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
}: ExportPanelProps) {
  const [categories, setCategories] = useState<DisplayCategory[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const navigate = useNavigate();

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

  const handleCategoryCodeClick = (categoryCode: string) => {
    navigate('/product-manager/manage-display-category', {
      state: withNavTs({
        openCategoryCode: categoryCode,
        focusCategoryCode: categoryCode,
      }),
    });
  };

  const handleGenerateExport = async () => {
    if (selectedCategories.length === 0) {
      onExportError('Please select at least one display category');
      return;
    }

    setLoading(true);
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
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Export generation failed';
      onExportError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const selectedCount = selectedCategories.length;
  const totalCount = categories.length;

  return (
    <div className="bg-white rounded border border-neutral-200 p-6 space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-blue-900 mb-2">Export Configuration</h2>
        <p className="text-sm text-neutral-600">
          Select one or more display categories to export. All associated product data will be included.
        </p>
      </div>

      {fetchError && (
        <div className="bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700">
          <strong>Error loading categories:</strong> {fetchError}
        </div>
      )}

      {/* Category Selection */}
      <div className="space-y-3">
        <div className="flex items-center justify-between mb-3">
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

        <div className="max-h-96 overflow-y-auto border border-neutral-200 rounded bg-neutral-50 p-3">
          {categories.length === 0 ? (
            <div className="text-sm text-neutral-500">No categories available</div>
          ) : (
            <div className="space-y-2">
              {categories.map((cat) => (
                <label
                  key={cat.code}
                  className="flex items-center gap-2 cursor-pointer hover:bg-white p-2 rounded transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={selectedCategories.includes(cat.code)}
                    onChange={() => handleSelectCategory(cat.code)}
                    className="w-4 h-4"
                  />
                  <span
                    onClick={(e) => {
                      e.preventDefault();
                      handleCategoryCodeClick(cat.code);
                    }}
                    className="text-sm font-medium text-blue-600 hover:text-blue-900 hover:underline cursor-pointer"
                    title="Click to edit this category"
                  >
                    {cat.code}
                  </span>
                  <span className="text-sm text-neutral-600">{cat.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Export Format (Future: could add options) */}
      <div>
        <label className="block text-sm font-medium text-neutral-700 mb-2">Export Format</label>
        <div className="flex items-center gap-2 text-sm text-neutral-600">
          <span>✓ Excel (.xlsx)</span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3 pt-4 border-t">
        <Button
          onClick={handleGenerateExport}
          disabled={loading || selectedCategories.length === 0}
          className="flex-1"
        >
          {loading ? 'Generating Export...' : 'Generate Export'}
        </Button>
      </div>
    </div>
  );
}
