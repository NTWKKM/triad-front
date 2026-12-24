import React from 'react';
import { WeaponDef } from '../core/types';

/**
 * Crisp Into-the-Breach-style tactical schematic glyphs for weapons & actions.
 * Each glyph communicates delivery pattern + push/pull/swap vector at a single glance.
 */
export const WeaponSchematicIcon: React.FC<{
  weapon: WeaponDef;
  active?: boolean;
  className?: string;
}> = ({ weapon, active = false, className = 'w-8 h-8' }) => {
  const strokeMain = active ? '#07101b' : '#eef6fc';
  const accent = active ? '#07101b' : '#f59e0b';
  const pushCol = active ? '#07101b' : '#facc15';
  const subCol = active ? 'rgba(7,16,27,0.35)' : 'rgba(148,197,240,0.28)';

  if (weapon.delivery === 'MELEE') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" fill="none" stroke={subCol} strokeWidth="1.5" />
        {/* Unit tile */}
        <rect x="5" y="12" width="7" height="8" fill={strokeMain} opacity="0.85" />
        {/* Impact burst */}
        <polygon points="15,10 19,16 15,22 14,16" fill={accent} />
        {/* Push arrow */}
        <path
          d="M19 16 H27 M24 12 L28 16 L24 20"
          fill="none"
          stroke={pushCol}
          strokeWidth="2.4"
          strokeLinecap="square"
        />
      </svg>
    );
  }

  if (weapon.delivery === 'LINE') {
    const isPull = weapon.pushDistance < 0;
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" fill="none" stroke={subCol} strokeWidth="1.5" />
        <rect x="4" y="13" width="6" height="6" fill={strokeMain} opacity="0.85" />
        {/* Line trajectory */}
        <line
          x1="10"
          y1="16"
          x2="23"
          y2="16"
          stroke={accent}
          strokeWidth="2"
          strokeDasharray="3 2"
        />
        <circle cx="24" cy="16" r="3.5" fill="none" stroke={strokeMain} strokeWidth="2" />
        {/* Pull or Push direction chevron */}
        {isPull ? (
          <path
            d="M19 11 L14 16 L19 21"
            fill="none"
            stroke={pushCol}
            strokeWidth="2.4"
            strokeLinecap="square"
          />
        ) : (
          <path
            d="M25 11 L29 16 L25 21"
            fill="none"
            stroke={pushCol}
            strokeWidth="2.4"
            strokeLinecap="square"
          />
        )}
      </svg>
    );
  }

  if (weapon.delivery === 'ARTILLERY') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" fill="none" stroke={subCol} strokeWidth="1.5" />
        {/* Lob arc */}
        <path
          d="M6 24 Q14 4 21 15"
          fill="none"
          stroke={accent}
          strokeWidth="2"
          strokeDasharray="3 2"
        />
        {/* Target center */}
        <circle cx="21" cy="17" r="3" fill={strokeMain} />
        {/* 4-way outward push ticks */}
        <path
          d="M21 10 V7 M21 24 V27 M14 17 H11 M28 17 H25"
          stroke={pushCol}
          strokeWidth="2.2"
          strokeLinecap="square"
        />
      </svg>
    );
  }

  if (weapon.delivery === 'SWAP') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" fill="none" stroke={subCol} strokeWidth="1.5" />
        <rect x="5" y="13" width="6" height="6" fill={strokeMain} />
        <rect x="21" y="13" width="6" height="6" fill="none" stroke={pushCol} strokeWidth="2" />
        <path
          d="M11 11 Q16 6 22 11 M20 8 L23 11 L19 12"
          fill="none"
          stroke={pushCol}
          strokeWidth="2"
        />
        <path
          d="M21 21 Q16 26 10 21 M12 24 L9 21 L13 20"
          fill="none"
          stroke={accent}
          strokeWidth="2"
        />
      </svg>
    );
  }

  // SELF_NOVA (Shield + 4-way outward blast)
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" fill="none" stroke={subCol} strokeWidth="1.5" />
      <polygon
        points="16,10 21,13 21,19 16,22 11,19 11,13"
        fill="none"
        stroke={strokeMain}
        strokeWidth="2"
      />
      <path
        d="M16 4 V8 M16 24 V28 M4 16 H8 M24 16 H28"
        stroke={pushCol}
        strokeWidth="2.4"
        strokeLinecap="square"
      />
    </svg>
  );
};

export const MoveSchematicIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active = false,
  className = 'w-6 h-6',
}) => {
  const c = active ? '#07101b' : '#38bdf8';
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <polygon points="12,3 21,9 12,15 3,9" fill="none" stroke={c} strokeWidth="1.8" />
      <path d="M12 15 V21 M8 18 L12 21 L16 18" fill="none" stroke={c} strokeWidth="2" />
    </svg>
  );
};

export const BeaconTowerIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <polygon points="8,21 10,8 14,8 16,21" fill="#e2eef8" stroke="#07101b" strokeWidth="1.5" />
    <rect x="9" y="13" width="6" height="3" fill="#f97316" />
    <circle cx="12" cy="5.5" r="3" fill="#fbbf24" />
    <path d="M5 5.5 L2 4 M19 5.5 L22 4" stroke="#fde047" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
