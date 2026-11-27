import React, { useState, useEffect } from 'react';
import DualListSelector from './DualListSelector';

interface Season {
  id: string;
  order: number;
  description: string;
}

interface MasterSeasonSelectorProps {
  selectedSeasons: Season[];
  onSelectionChange: (seasons: Season[]) => void;
}

export default function MasterSeasonSelector({
  selectedSeasons,
  onSelectionChange,
}: MasterSeasonSelectorProps) {
  const [availableSeasons, setAvailableSeasons] = useState<Season[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch available seasons on mount
  useEffect(() => {
    const fetchSeasons = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/lookups/master-seasons');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setAvailableSeasons(data || []);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Failed to fetch seasons';
        setError(errorMsg);
        console.error('[MasterSeasonSelector] Error:', errorMsg);
      } finally {
        setLoading(false);
      }
    };
    fetchSeasons();
  }, []);

  // Calculate which seasons are truly "available" (not selected)
  const selectedIds = new Set(selectedSeasons.map((s) => s.id));
  const realAvailableSeasons = availableSeasons.filter((s) => !selectedIds.has(s.id));

  const handleAdd = (season: Season) => {
    onSelectionChange([...selectedSeasons, season]);
  };

  const handleRemove = (season: Season) => {
    onSelectionChange(selectedSeasons.filter((s) => s.id !== season.id));
  };

  const handleAddAll = () => {
    onSelectionChange([...selectedSeasons, ...realAvailableSeasons]);
  };

  const handleRemoveAll = () => {
    onSelectionChange([]);
  };

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700">
        <strong>Error loading seasons:</strong> {error}
      </div>
    );
  }

  return (
    <DualListSelector
      label="Master Pricing Seasons"
      availableItems={realAvailableSeasons}
      selectedItems={selectedSeasons}
      onAdd={handleAdd}
      onRemove={handleRemove}
      onAddAll={handleAddAll}
      onRemoveAll={handleRemoveAll}
      loading={loading}
    />
  );
}
