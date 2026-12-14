import React, { useState } from 'react';

interface ListItem {
  id: string | number;
  order?: number;
  description: string;
}

interface DualListSelectorProps {
  label: string;
  availableItems: ListItem[];
  selectedItems: ListItem[];
  onAddMany: (items: ListItem[]) => void;
  onRemoveMany: (items: ListItem[]) => void;
  loading?: boolean;
}

type Highlight = { ids: Set<string | number>; anchor: number | null };

const emptyHighlight = (): Highlight => ({ ids: new Set(), anchor: null });

// Windows-style selection: click = single, Ctrl = toggle, Shift = range from anchor.
function nextHighlight(
  prev: Highlight,
  items: ListItem[],
  index: number,
  e: React.MouseEvent
): Highlight {
  const item = items[index];

  if (e.shiftKey && prev.anchor !== null) {
    const start = Math.min(prev.anchor, index);
    const end = Math.max(prev.anchor, index);
    const range = items.slice(start, end + 1).map((i) => i.id);
    const ids = e.ctrlKey || e.metaKey ? new Set([...prev.ids, ...range]) : new Set(range);
    return { ids, anchor: prev.anchor };
  }

  if (e.ctrlKey || e.metaKey) {
    const ids = new Set(prev.ids);
    if (ids.has(item.id)) ids.delete(item.id);
    else ids.add(item.id);
    return { ids, anchor: index };
  }

  return { ids: new Set([item.id]), anchor: index };
}

export default function DualListSelector({
  label,
  availableItems,
  selectedItems,
  onAddMany,
  onRemoveMany,
  loading = false,
}: DualListSelectorProps) {
  const [availableHighlight, setAvailableHighlight] = useState<Highlight>(emptyHighlight);
  const [selectedHighlight, setSelectedHighlight] = useState<Highlight>(emptyHighlight);

  const handleAvailableClick = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    setAvailableHighlight((prev) => nextHighlight(prev, availableItems, index, e));
  };

  const handleSelectedClick = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    setSelectedHighlight((prev) => nextHighlight(prev, selectedItems, index, e));
  };

  const moveRight = () => {
    const items = availableItems.filter((i) => availableHighlight.ids.has(i.id));
    if (items.length === 0) return;
    onAddMany(items);
    setAvailableHighlight(emptyHighlight());
  };

  const moveLeft = () => {
    const items = selectedItems.filter((i) => selectedHighlight.ids.has(i.id));
    if (items.length === 0) return;
    onRemoveMany(items);
    setSelectedHighlight(emptyHighlight());
  };

  return (
    <div className="flex flex-col h-full gap-2">
      <div className="text-sm font-medium text-neutral-700">{label}</div>

      <div className="flex gap-2 flex-1 min-h-0">
        {/* Available Items Column */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="shrink-0 mb-1">
            <span className="text-xs text-neutral-600">Available ({availableItems.length})</span>
          </div>
          <div className="flex-1 min-h-0 border border-neutral-200 rounded bg-neutral-50 p-2 overflow-y-auto">
            {availableItems.length === 0 ? (
              <div className="text-xs text-neutral-500">No items available</div>
            ) : (
              <div className="space-y-1">
                {availableItems.map((item, index) => (
                  <button
                    key={item.id}
                    onClick={(e) => handleAvailableClick(index, e)}
                    disabled={loading}
                    className={`w-full text-left text-xs p-2 rounded select-none disabled:opacity-50 transition-colors ${
                      availableHighlight.ids.has(item.id)
                        ? 'border border-blue-500 bg-blue-200'
                        : 'bg-white border border-transparent hover:border-blue-300 hover:bg-blue-50'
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
            onClick={moveRight}
            disabled={loading}
            className="p-2 text-sm font-semibold text-blue-600 hover:bg-blue-100 disabled:text-neutral-400 disabled:bg-transparent rounded transition-colors"
            title="Move highlighted items to Selected"
          >
            &rsaquo;
          </button>
          <button
            onClick={moveLeft}
            disabled={loading}
            className="p-2 text-sm font-semibold text-blue-600 hover:bg-blue-100 disabled:text-neutral-400 disabled:bg-transparent rounded transition-colors"
            title="Move highlighted items back to Available"
          >
            &lsaquo;
          </button>
        </div>

        {/* Selected Items Column */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="shrink-0 mb-1">
            <span className="text-xs text-neutral-600">Selected ({selectedItems.length})</span>
          </div>
          <div className="flex-1 min-h-0 border border-neutral-200 rounded bg-blue-50 p-2 overflow-y-auto">
            {selectedItems.length === 0 ? (
              <div className="text-xs text-neutral-500">No items selected</div>
            ) : (
              <div className="space-y-1">
                {selectedItems.map((item, index) => (
                  <button
                    key={item.id}
                    onClick={(e) => handleSelectedClick(index, e)}
                    disabled={loading}
                    className={`w-full text-left text-xs p-2 rounded select-none disabled:opacity-50 transition-colors ${
                      selectedHighlight.ids.has(item.id)
                        ? 'border border-blue-600 bg-blue-300'
                        : 'bg-blue-100 hover:bg-blue-200 border border-blue-300'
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
