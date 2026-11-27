import React, { useState } from 'react';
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
  const [lastSelectedAvailableIndex, setLastSelectedAvailableIndex] = useState<number | null>(null);
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);
  const [focusedAvailableIndex, setFocusedAvailableIndex] = useState<number | null>(null);
  const [focusedSelectedIndex, setFocusedSelectedIndex] = useState<number | null>(null);

  const handleAvailableItemClick = (item: ListItem, index: number, e: React.MouseEvent) => {
    e.preventDefault();

    // Single click (no modifiers): just focus the item, don't add it
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
      setFocusedAvailableIndex(index);
      setLastSelectedAvailableIndex(index);
      return;
    }

    // Ctrl/Cmd + Click: Add or remove from selection
    if (e.ctrlKey || e.metaKey) {
      const isSelected = selectedItems.some((s) => s.id === item.id);
      if (isSelected) {
        onRemove(item);
      } else {
        onAdd(item);
      }
      setFocusedAvailableIndex(index);
      setLastSelectedAvailableIndex(index);
      return;
    }

    // Shift + Click: Range select (add all items in range)
    if (e.shiftKey && lastSelectedAvailableIndex !== null) {
      const start = Math.min(lastSelectedAvailableIndex, index);
      const end = Math.max(lastSelectedAvailableIndex, index);
      
      for (let i = start; i <= end; i++) {
        if (i < availableItems.length) {
          const rangeItem = availableItems[i];
          const isSelected = selectedItems.some((s) => s.id === rangeItem.id);
          if (!isSelected) {
            onAdd(rangeItem);
          }
        }
      }
      setFocusedAvailableIndex(index);
      setLastSelectedAvailableIndex(index);
    }
  };

  const handleSelectedItemClick = (item: ListItem, index: number, e: React.MouseEvent) => {
    e.preventDefault();

    // Single click (no modifiers): just focus the item, don't remove it
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
      setFocusedSelectedIndex(index);
      setLastSelectedIndex(index);
      return;
    }

    // Ctrl/Cmd + Click: Remove from selection
    if (e.ctrlKey || e.metaKey) {
      onRemove(item);
      setFocusedSelectedIndex(index);
      setLastSelectedIndex(index);
      return;
    }

    // Shift + Click: Range select (remove all items in range)
    if (e.shiftKey && lastSelectedIndex !== null) {
      const start = Math.min(lastSelectedIndex, index);
      const end = Math.max(lastSelectedIndex, index);
      
      for (let i = start; i <= end; i++) {
        if (i < selectedItems.length) {
          onRemove(selectedItems[i]);
        }
      }
      setFocusedSelectedIndex(index);
      setLastSelectedIndex(index);
    }
  };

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
                {availableItems.map((item, index) => (
                  <button
                    key={item.id}
                    onClick={(e) => handleAvailableItemClick(item, index, e)}
                    disabled={loading}
                    className={`w-full text-left text-xs p-2 rounded bg-white disabled:opacity-50 transition-colors ${
                      focusedAvailableIndex === index
                        ? 'border-2 border-blue-400 bg-blue-50'
                        : 'border border-transparent hover:border-blue-300 hover:bg-blue-50'
                    }`}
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
                {selectedItems.map((item, index) => (
                  <button
                    key={item.id}
                    onClick={(e) => handleSelectedItemClick(item, index, e)}
                    disabled={loading}
                    className={`w-full text-left text-xs p-2 rounded disabled:opacity-50 transition-colors ${
                      focusedSelectedIndex === index
                        ? 'border-2 border-blue-500 bg-blue-200'
                        : 'bg-blue-100 hover:bg-blue-150 border border-blue-300 hover:border-blue-400'
                    }`}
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
