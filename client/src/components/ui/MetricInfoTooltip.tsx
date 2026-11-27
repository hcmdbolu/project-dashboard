// Reusable top-right hover/focus info button explaining how a metric card is calculated and used
import React, { useState } from 'react';
import { Info } from 'lucide-react';

// Props describing the metric card title, plain-English purpose, and optional formula/data source
interface MetricInfoTooltipProps {
  title: string;
  description: string;
  formula?: string;
  align?: 'right' | 'left';
}

// Accessible (i) badge that opens a dark floating explanation card on hover, focus, or tap without triggering parent card clicks
export const MetricInfoTooltip: React.FC<MetricInfoTooltipProps> = ({
  title,
  description,
  formula,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="no-print relative inline-flex shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Use role="button" span instead of <button> so this tooltip safely nests inside clickable KPI card buttons */}
      <span
        role="button"
        tabIndex={0}
        aria-label={`How ${title} works`}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            setOpen((prev) => !prev);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="inline-flex h-5 w-5 cursor-help items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-400 transition hover:border-gsl-300 hover:bg-gsl-50 hover:text-gsl-700 focus:border-gsl-500 focus:outline-none focus:ring-2 focus:ring-gsl-500/30"
      >
        <Info className="h-3 w-3" />
      </span>

      {/* Floating explanation card shown on hover or keyboard focus */}
      {open && (
        <div
          role="tooltip"
          className={`animate-fade-in pointer-events-none absolute top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/90 bg-slate-900/95 p-3 text-left text-white shadow-xl backdrop-blur-sm ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <p className="text-[11px] font-bold text-emerald-300">{title}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-100">{description}</p>
          {formula && (
            <div className="mt-2 border-t border-slate-700/80 pt-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                How It Works
              </p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-slate-300">{formula}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
