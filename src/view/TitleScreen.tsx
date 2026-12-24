import React from 'react';
import { Locale } from '../core/types';
import { t } from '../data/locales';
import { Award, Play, RotateCcw, Settings } from 'lucide-react';

interface TitleScreenProps {
  locale: Locale;
  hasSave: boolean;
  unlockedMedals: number;
  totalMedals: number;
  onStartNew: () => void;
  onContinue: () => void;
  onOpenCareer: () => void;
  onOpenSettings: () => void;
  onToggleLocale: () => void;
}

const TITLE_BG_SRC = 'assets/images/title_salt_signal_bg_1797992275032.jpg';

export const TitleScreen: React.FC<TitleScreenProps> = ({
  locale,
  hasSave,
  unlockedMedals,
  totalMedals,
  onStartNew,
  onContinue,
  onOpenCareer,
  onOpenSettings,
  onToggleLocale,
}) => {
  return (
    <div className="relative w-full h-full overflow-hidden bg-[#060f1a] flex flex-col justify-between">
      {/* Full-bleed illustrated key art backdrop */}
      <img
        src={TITLE_BG_SRC}
        alt="Salt and Signal coastal breakwater lighthouse and salvage drones"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />

      {/* Measured Into-the-Breach tactical scrim anchored to left negative space */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(6,15,26,0.95) 0%, rgba(6,15,26,0.82) 38%, rgba(6,15,26,0.18) 72%, rgba(6,15,26,0.38) 100%)',
        }}
      />

      {/* Subtle tactical chart grid lines over left backdrop */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none opacity-15"
        aria-hidden="true"
      >
        <defs>
          <pattern id="title-tactical-grid" width="56" height="56" patternUnits="userSpaceOnUse">
            <path d="M 56 0 L 0 0 0 56" fill="none" stroke="#7dd3fc" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#title-tactical-grid)" />
      </svg>

      {/* Top right minimal utility controls */}
      <div className="relative z-10 flex justify-end items-center gap-2 p-6">
        <button
          type="button"
          onClick={onOpenCareer}
          className="itb-btn-secondary flex items-center gap-2 px-3.5 py-2 text-xs font-bold tracking-wide cursor-pointer whitespace-nowrap"
        >
          <Award className="w-3.5 h-3.5 text-[#fbbf24]" />
          <span>
            {t(locale, 'BTN_CAREER')} ({unlockedMedals}/{totalMedals})
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleLocale}
          className="itb-btn-secondary px-3.5 py-2 text-xs font-bold tracking-wide cursor-pointer whitespace-nowrap"
        >
          {locale === 'en' ? 'ภาษาไทย (TH)' : 'English (EN)'}
        </button>
      </div>

      {/* Left-third negative-space title emblem & primary actions */}
      <div className="relative z-10 flex-1 flex items-center px-8 md:px-16 max-w-2xl">
        <div className="space-y-8">
          <div className="space-y-4">
            <svg
              viewBox="0 0 436 124"
              className="w-full max-w-[420px] h-auto drop-shadow-[0_8px_22px_rgba(0,0,0,0.8)]"
              role="img"
              aria-label="Salt and Signal"
            >
              {/* Machined hex crest plaque */}
              <g transform="translate(4, 12)">
                <polygon
                  points="32,2 60,18 60,72 32,88 4,72 4,18"
                  fill="#0b1a2b"
                  stroke="#f59e0b"
                  strokeWidth="2.8"
                />
                <polygon
                  points="32,8 54,21 54,69 32,82 10,69 10,21"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1"
                  opacity="0.55"
                />
                <polygon points="32,26 54,19 54,33" fill="#fbbf24" opacity="0.6" />
                <polygon points="32,26 10,19 10,33" fill="#2dd4bf" opacity="0.5" />
                <polygon points="26,66 29,29 35,29 38,66" fill="#eef4f8" />
                <rect x="27" y="44" width="10" height="6" fill="#f97316" />
                <circle cx="32" cy="25" r="4.5" fill="#fde047" />
                <path
                  d="M14 70 Q23 64 32 70 T50 70"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>

              <text
                x="80"
                y="58"
                fill="#f8fafc"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontSize="54"
                letterSpacing="3"
              >
                SALT &amp; SIGNAL
              </text>
              <rect x="82" y="68" width="322" height="3.5" fill="#f59e0b" />
              <rect x="82" y="75" width="184" height="2" fill="#38bdf8" />
              <text
                x="82"
                y="98"
                fill="#cbd5e1"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
                fontSize="11.5"
                letterSpacing="2"
              >
                PERFECT-INFORMATION PUZZLE TACTICS
              </text>
            </svg>

            <p className="text-base md:text-lg text-[#d7e5f0] max-w-md leading-relaxed">
              {t(locale, 'GAME_TAGLINE')}
            </p>
          </div>

          {/* Primary Menu Actions (<= 3 crisp machined CTAs) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-lg">
            {hasSave ? (
              <>
                <button
                  type="button"
                  data-start="true"
                  onClick={onContinue}
                  className="itb-btn-primary flex items-center justify-center gap-2.5 px-7 py-3.5 font-display text-lg font-extrabold tracking-wider uppercase cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t(locale, 'BTN_CONTINUE')}</span>
                </button>
                <button
                  type="button"
                  onClick={onStartNew}
                  className="itb-btn-secondary flex items-center justify-center gap-2 px-5 py-3.5 font-bold text-sm cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t(locale, 'BTN_START_NEW')}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-start="true"
                onClick={onStartNew}
                className="itb-btn-primary flex items-center justify-center gap-2.5 px-8 py-4 font-display text-xl font-extrabold tracking-wider uppercase cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t(locale, 'BTN_START_NEW')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t(locale, 'BTN_SETTINGS')}
              className="itb-btn-secondary flex items-center justify-center gap-2 px-5 py-3.5 font-bold text-sm cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-4 h-4" />
              <span>{t(locale, 'BTN_SETTINGS')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom safe-margin flat borderless control hint */}
      <div className="relative z-10 px-8 md:px-16 pb-6 text-xs text-[#9cb4c9] tracking-wide">
        Enter / Space Start · 8×8 Perfect Information · Push, Pull &amp; Displace · Mouse / Keyboard / Gamepad · EN / ไทย
      </div>
    </div>
  );
};
