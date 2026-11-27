import React from 'react';
import Button from './Button';

interface ListItem {
  id: string | number;
  order?: number;
  description: string;
}

interface DualListSelectorProps {
  label: string;
  availableItems: ListItem[];
  selectedItems: ListItem[];
  onAdd: (item: ListItem) => void;
  onRemove: (item: ListItem) => void;
  onAddAll?: () => void;
  onRemoveAll?: () => void;
  loading?: boolean;
}

export default function DualListSelector({
  label,
  availableItems,
  selectedItems,
  onAdd,
  onRemove,
  onAddAll,
  onRemoveAll,
  loading = false,
}: DualListSelectorProps) {
  return (
    <div className="flex flex-col h-full gap-2">
      <div className="text-sm font-medium text-neutral-700">{label}</div>

      <div className="flex gap-2 flex-1 min-h-0">
        {/* Available Items Column */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="shrink-0 flex items-center justify-between mb-1">
            <span className="text-xs text-neutral-600">Available ({availableItems.length})</span>
            {onAddAll && (
              <button
                onClick={onAddAll}
                disabled={loading || availableItems.length === 0}
                className="text-xs text-blue-600 hover:text-blue-700 disabled:text-neutral-400"
              >
                Select All
              </button>
            )}
          </div>
          <div className="flex-1 min-h-0 border border-neutral-200 rounded bg-neutral-50 p-2 overflow-y-auto">
            {availableItems.length === 0 ? (
              <div className="text-xs text-neutral-500">No items available</div>
            ) : (
              <div className="space-y-1">
                {availableItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onAdd(item)}
                    disabled={loading}
                    className="w-full text-left text-xs p-2 rounded bg-white hover:bg-blue-50 disabled:opacity-50 border border-transparent hover:border-blue-300 transition-colors"
                  >
                    <div className="font-medium text-blue-600">{item.id}</div>
                    <div className="text-neutral-600 truncate">{item.description}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Arrow Buttons */}
        <div className="shrink-0 flex flex-col items-center justify-center gap-2 py-2">
          <button
            onClick={onAddAll}
            disabled={loading || availableItems.length === 0}
            className="p-2 text-sm font-semibold text-blue-600 hover:bg-blue-100 disabled:text-neutral-400 disabled:bg-transparent rounded transition-colors"
            title="Select All"
          >
            »
          </button>
          <button
            onClick={onRemoveAll}
            disabled={loading || selectedItems.length === 0}
            className="p-2 text-sm font-semibold text-blue-600 hover:bg-blue-100 disabled:text-neutral-400 disabled:bg-transparent rounded transition-colors"
            title="Deselect All"
          >
            «
          </button>
        </div>

        {/* Selected Items Column */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="shrink-0 flex items-center justify-between mb-1">
            <span className="text-xs text-neutral-600">Selected ({selectedItems.length})</span>
            {onRemoveAll && (
              <button
                onClick={onRemoveAll}
                disabled={loading || selectedItems.length === 0}
                className="text-xs text-blue-600 hover:text-blue-700 disabled:text-neutral-400"
              >
                Clear All
              </button>
            )}
          </div>
          <div className="flex-1 min-h-0 border border-neutral-200 rounded bg-blue-50 p-2 overflow-y-auto">
            {selectedItems.length === 0 ? (
              <div className="text-xs text-neutral-500">No items selected</div>
            ) : (
              <div className="space-y-1">
                {selectedItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onRemove(item)}
                    disabled={loading}
                    className="w-full text-left text-xs p-2 rounded bg-blue-100 hover:bg-blue-200 disabled:opacity-50 border border-blue-300 transition-colors"
                  >
                    <div className="font-medium text-blue-700">{item.id}</div>
                    <div className="text-blue-600 truncate">{item.description}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
