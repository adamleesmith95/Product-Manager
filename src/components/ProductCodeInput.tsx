import React, { useState } from 'react';

interface ProductCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  onParsedChange: (codes: string[]) => void;
}

function parseCodes(input: string): string[] {
  if (!input.trim()) return [];
  
  // Split by space or comma, filter empty, remove duplicates
  const codes = input
    .split(/[\s,]+/)
    .map((code) => code.trim())
    .filter((code) => code.length > 0);
  
  // Remove duplicates while preserving order
  const seen = new Set<string>();
  return codes.filter((code) => {
    if (seen.has(code)) return false;
    seen.add(code);
    return true;
  });
}

export default function ProductCodeInput({
  value,
  onChange,
  onParsedChange,
}: ProductCodeInputProps) {
  const [focused, setFocused] = useState(false);

  const handleBlur = () => {
    setFocused(false);
    const parsed = parseCodes(value);
    onParsedChange(parsed);
  };

  return (
    <div className="flex flex-col h-full gap-2">
      <label className="text-sm font-medium text-neutral-700">
        Product/Component Codes
      </label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={handleBlur}
        placeholder="Enter space or comma-separated product/component codes (optional)"
        className="flex-1 p-3 border border-neutral-200 rounded bg-white text-sm font-mono resize-none focus:ring-2 focus:ring-blue-400 focus:border-transparent"
      />
      {value.trim() && !focused && (
        <div className="text-xs text-neutral-600">
          {parseCodes(value).length} code(s) will be used for filtering
        </div>
      )}
    </div>
  );
}
