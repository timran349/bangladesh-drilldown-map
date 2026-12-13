import React from 'react';

interface CompassRoseProps {
  onClick?: () => void;
  title?: string;
}

export const CompassRose: React.FC<CompassRoseProps> = ({
  onClick,
  title = 'North · Click to re-fit current view',
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label="Compass Rose — North Up"
      className="group pointer-events-auto flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-slate-300/80 bg-white/90 shadow-sm backdrop-blur-md transition-all hover:scale-105 hover:border-emerald-400 hover:bg-white hover:shadow-md active:scale-95"
    >
      <svg
        viewBox="0 0 48 48"
        className="h-9 w-9 transition-transform duration-300 group-hover:rotate-[-6deg]"
        fill="none"
        aria-hidden="true"
      >
        {/* Outer degree ring */}
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke="#CBD5E1"
          strokeWidth="1"
          strokeDasharray="1.5 2.5"
        />
        <circle cx="24" cy="24" r="14.5" stroke="#E2E8F0" strokeWidth="0.75" />

        {/* Cardinal ticks */}
        <line x1="24" y1="3" x2="24" y2="6.5" stroke="#0F172A" strokeWidth="1.2" />
        <line x1="24" y1="41.5" x2="24" y2="45" stroke="#94A3B8" strokeWidth="1" />
        <line x1="3" y1="24" x2="6.5" y2="24" stroke="#94A3B8" strokeWidth="1" />
        <line x1="41.5" y1="24" x2="45" y2="24" stroke="#94A3B8" strokeWidth="1" />

        {/* North needle (crimson/emerald accent) */}
        <polygon points="24,8 27.6,24 24,22 20.4,24" fill="#DC2626" />
        {/* South needle */}
        <polygon points="24,40 27.6,24 24,26 20.4,24" fill="#CBD5E1" />

        {/* Center jewel */}
        <circle cx="24" cy="24" r="2.2" fill="#FFFFFF" stroke="#334155" strokeWidth="1.2" />

        {/* N label */}
        <text
          x="24"
          y="7"
          textAnchor="middle"
          fill="#0F172A"
          fontSize="5.5"
          fontWeight="700"
          fontFamily="Inter, sans-serif"
        >
          N
        </text>
      </svg>
    </button>
  );
};
