import React from 'react';

type ActiveState = 'active' | 'inactive' | 'both';

interface ActiveStateFilterProps {
  value: ActiveState;
  onChange: (value: ActiveState) => void;
  compact?: boolean;
}

export default function ActiveStateFilter({ value, onChange, compact = false }: ActiveStateFilterProps) {
  if (compact) {
    return (
      <div className="flex items-center gap-3">
        {(['active', 'inactive', 'both'] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="active-state"
              value={option}
              checked={value === option}
              onChange={(e) => onChange(e.target.value as ActiveState)}
              className="w-3 h-3"
            />
            <span className="text-xs text-neutral-700">
              {option === 'both' ? 'Both' : option === 'active' ? 'Active' : 'Inactive'}
            </span>
          </label>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="text-sm font-medium text-neutral-700">Active State Filter</label>
      <div className="space-y-2">
        {(['active', 'inactive', 'both'] as const).map((option) => (
          <label key={option} className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="active-state"
              value={option}
              checked={value === option}
              onChange={(e) => onChange(e.target.value as ActiveState)}
              className="w-4 h-4"
            />
            <span className="text-sm text-neutral-700 capitalize">
              {option === 'both' ? 'Both (Active & Inactive)' : option}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
