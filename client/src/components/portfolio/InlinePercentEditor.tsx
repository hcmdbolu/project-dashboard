// Inline completion percentage progress bar and editable number input for portfolio table rows
import React, { useEffect, useState } from 'react';

// Props controlling current percentage, write access, and async save callback
interface InlinePercentEditorProps {
  value: number;
  canEdit: boolean;
  onCommit: (nextValue: number) => Promise<boolean>;
}

// Editable percentage indicator with Enter/blur commit and Escape revert support
export const InlinePercentEditor: React.FC<InlinePercentEditorProps> = ({
  value,
  canEdit,
  onCommit,
}) => {
  // Maintain string draft so users can clear/type freely before committing
  const [draft, setDraft] = useState<string>(String(value));
  const [saving, setSaving] = useState(false);

  // Sync draft when parent value updates via realtime sync or modal edit
  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  // Parse, clamp to 0-100, and persist updated percentage on blur or Enter
  const commit = async () => {
    const parsed = Number(draft);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped === value) return;

    setSaving(true);
    const ok = await onCommit(clamped);
    setSaving(false);
    // Revert displayed input if persistence failed
    if (!ok) {
      setDraft(String(value));
    }
  };

  // Render static progress bar + percentage label for read-only users
  if (!canEdit) {
    return (
      <div className="flex min-w-[120px] items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-gsl-700 transition-all"
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          />
        </div>
        <span className="w-9 text-right text-xs font-semibold text-slate-700">
          {value}%
        </span>
      </div>
    );
  }

  return (
    <div className="flex min-w-[136px] items-center gap-2">
      {/* Live-preview progress track reacting to typed draft value */}
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-gsl-700 transition-all"
          style={{ width: `${Math.max(0, Math.min(100, Number(draft) || 0))}%` }}
        />
      </div>
      <div className="relative flex items-center">
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          disabled={saving}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              setDraft(String(value));
              (e.target as HTMLInputElement).blur();
            }
          }}
          aria-label="Percent complete"
          className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-right text-xs font-semibold text-slate-800 focus:border-gsl-600 focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <span className="ml-1 text-xs text-slate-500">%</span>
      </div>
    </div>
  );
};
