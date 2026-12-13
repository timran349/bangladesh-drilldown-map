import React from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';
import type { AdminLevel, BreadcrumbItem } from '../types/geo';

interface BreadcrumbBarProps {
  items: BreadcrumbItem[];
  hasSelection: boolean;
  onSelectLevel: (level: AdminLevel) => void;
  onReset: () => void;
}

export const BreadcrumbBar: React.FC<BreadcrumbBarProps> = ({
  items,
  hasSelection,
  onSelectLevel,
  onReset,
}) => {
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
      <nav
        aria-label="Administrative hierarchy breadcrumb"
        className="flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-300/70 bg-white/92 px-2 py-1 shadow-sm backdrop-blur-md"
      >
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <React.Fragment key={`${item.level}-${item.id}`}>
              {idx > 0 && (
                <ChevronRight
                  className="h-3 w-3 shrink-0 text-slate-300"
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={() => onSelectLevel(item.level)}
                disabled={isLast}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs transition-colors ${
                  isLast
                    ? 'cursor-default font-semibold text-slate-900'
                    : 'cursor-pointer font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="max-w-[120px] truncate sm:max-w-[160px]">
                  {item.label}
                </span>
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      {hasSelection && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300/70 bg-white/92 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-md transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-900 active:scale-[0.98]"
          title="Reset to National View (Esc to step up)"
        >
          <RotateCcw className="h-3 w-3 text-emerald-600" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      )}
    </div>
  );
};
