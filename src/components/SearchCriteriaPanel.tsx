import React, { useState, useEffect } from 'react';
import Button from './Button';
import DualListSelector from './DualListSelector';
import PHCInput from './PHCInput';
import ProductCodeInput from './ProductCodeInput';
import MasterSeasonSelector from './MasterSeasonSelector';
import ActiveStateFilter from './ActiveStateFilter';

interface DisplayCategory {
  id: string;
  code: string;
  label: string;
  groupCode: string;
  groupLabel: string;
  displayOrder: number;
}

interface Season {
  id: string;
  order: number;
  description: string;
}

type ActiveState = 'active' | 'inactive' | 'both';

interface ExportResult {
  success: boolean;
  fileName: string;
  recordCount: number;
  categoryCount: number;
  fileSizeBytes: number;
  generatedAt: string;
  downloadUrl: string;
  fileId: string;
}

interface SearchCriteriaPanelProps {
  onExportStart: () => void;
  onExportComplete: (result: ExportResult) => void;
  onExportError: (error: string) => void;
  onDownload: (fileId: string, fileName: string) => void;
  isLoading: boolean;
}

export default function SearchCriteriaPanel({
  onExportStart,
  onExportComplete,
  onExportError,
  onDownload,
  isLoading,
}: SearchCriteriaPanelProps) {
  // Text input filters
  const [phcInput, setPhcInput] = useState('');
  const [componentInput, setComponentInput] = useState('');
  const [parsedPhcCodes, setParsedPhcCodes] = useState<string[]>([]);
  const [parsedComponentCodes, setParsedComponentCodes] = useState<string[]>([]);

  // Dual-list filters
  const [availableSeasons, setAvailableSeasons] = useState<Season[]>([]);
  const [selectedSeasons, setSelectedSeasons] = useState<Season[]>([]);

  const [availableCategories, setAvailableCategories] = useState<DisplayCategory[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<DisplayCategory[]>([]);

  // Other filters
  const [activeState, setActiveState] = useState<ActiveState>('active');

  // UI state
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Fetch available categories on mount
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        setFetchError(null);
        const res = await fetch('/api/lookups/display-categories');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const categories = data.rows || [];
        setAvailableCategories(
          categories.map((cat: any) => ({
            id: cat.code,
            code: cat.code,
            label: cat.label,
            groupCode: cat.groupCode,
            groupLabel: cat.groupLabel,
            displayOrder: cat.displayOrder,
          }))
        );
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Failed to fetch categories';
        setFetchError(errorMsg);
        onExportError(errorMsg);
      }
    };
    fetchCategories();
  }, [onExportError]);

  // Recalculate which categories are "available" (not selected)
  const selectedCategoryIds = new Set(selectedCategories.map((c) => c.id));
  const realAvailableCategories = availableCategories.filter((c) => !selectedCategoryIds.has(c.id));

  const handleAddCategory = (category: DisplayCategory) => {
    setSelectedCategories([...selectedCategories, category]);
  };

  const handleRemoveCategory = (category: DisplayCategory) => {
    setSelectedCategories(selectedCategories.filter((c) => c.id !== category.id));
  };

  const handleAddAllCategories = () => {
    setSelectedCategories([...selectedCategories, ...realAvailableCategories]);
  };

  const handleRemoveAllCategories = () => {
    setSelectedCategories([]);
  };

  // Check if ANY filter has content
  const hasAnyFilter =
    parsedPhcCodes.length > 0 ||
    parsedComponentCodes.length > 0 ||
    selectedSeasons.length > 0 ||
    selectedCategories.length > 0 ||
    activeState !== 'active';

  const handleFinish = async () => {
    if (!hasAnyFilter) {
      onExportError('Please specify at least one filter');
      return;
    }

    onExportStart();

    try {
      const res = await fetch('/api/upload-tool/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayCategoryCodes: selectedCategories.map((c) => c.code),
          productHeaderCodes: parsedPhcCodes,
          productComponentCodes: parsedComponentCodes,
          masterSeasonCodes: selectedSeasons.map((s) => s.id),
          activeState,
          exportFormat: 'xlsx',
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

  return (
    <div className="bg-white rounded border border-neutral-200 p-6 flex flex-col h-full min-h-0">
      {/* Header with Title and Active State Filter on same row */}
      <div className="shrink-0 mb-6 flex items-start justify-between gap-6">
        <div>
          <h2 className="text-lg font-semibold text-blue-900 mb-2">Search Criteria</h2>
          <p className="text-sm text-neutral-600">
            Specify filters to narrow down the export. All filters are optional.
          </p>
        </div>
        
        {/* Active State Filter - moved to right side of header */}
        <div className="shrink-0 pt-1">
          <ActiveStateFilter value={activeState} onChange={setActiveState} compact={false} />
        </div>
      </div>

      {fetchError && (
        <div className="shrink-0 bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700 mb-4">
          <strong>Error loading categories:</strong> {fetchError}
        </div>
      )}

      {/* Text Input Filters Row with Information */}
      <div className="shrink-0 mb-6">
        <div className="text-sm font-medium text-neutral-700 mb-3">Product/Component Codes</div>
        <div className="grid grid-cols-2 gap-6">
          {/* PHC Input */}
          <div className="flex flex-col min-h-0">
            <PHCInput value={phcInput} onChange={setPhcInput} onParsedChange={setParsedPhcCodes} />
          </div>

          {/* Component Code Input */}
          <div className="flex flex-col min-h-0">
            <ProductCodeInput
              value={componentInput}
              onChange={setComponentInput}
              onParsedChange={setParsedComponentCodes}
            />
          </div>
        </div>
      </div>

      {/* Dual-List Filters Row — expands and scrolls internally */}
      <div className="flex-1 min-h-0 grid grid-cols-2 gap-6 mb-6 overflow-y-auto pr-2">
        {/* Row 1: Display Categories Selector (LEFT) */}
        <div className="flex flex-col min-h-0">
          <DualListSelector
            label="Display Categories"
            availableItems={realAvailableCategories.map((c) => ({
              id: c.code,
              order: c.displayOrder,
              description: `${c.code} - ${c.label}`,
            }))}
            selectedItems={selectedCategories.map((c) => ({
              id: c.code,
              order: c.displayOrder,
              description: `${c.code} - ${c.label}`,
            }))}
            onAdd={(item) => {
              const category = realAvailableCategories.find((c) => c.code === item.id);
              if (category) handleAddCategory(category);
            }}
            onRemove={(item) => {
              handleRemoveCategory(selectedCategories.find((c) => c.code === item.id)!);
            }}
            onAddAll={handleAddAllCategories}
            onRemoveAll={handleRemoveAllCategories}
            loading={isLoading}
          />
        </div>

        {/* Row 1: Master Seasons Selector (RIGHT) */}
        <div className="flex flex-col min-h-0">
          <MasterSeasonSelector
            selectedSeasons={selectedSeasons}
            onSelectionChange={setSelectedSeasons}
          />
        </div>
      </div>

      {/* Action Button — stays fixed at bottom */}
      <div className="shrink-0 pt-4 border-t">
        <Button
          onClick={handleFinish}
          disabled={isLoading || !hasAnyFilter}
          className="w-full"
        >
          {isLoading ? 'Finishing...' : 'Finish'}
        </Button>
      </div>
    </div>
  );
}
