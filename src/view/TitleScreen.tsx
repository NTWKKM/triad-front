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

const TITLE_BG_SRC = '/src/assets/images/title_salt_signal_bg_1797992275032.jpg';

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
    <div className="relative w-full h-full overflow-hidden bg-[#06101c] flex flex-col justify-between">
      {/* Full-bleed illustrated key art backdrop */}
      <img
        src={TITLE_BG_SRC}
        alt="Salt and Signal coastal breakwater lighthouse and salvage drones"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />

      {/* Measured contrast scrim anchored to left negative space */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(6,16,28,0.92) 0%, rgba(6,16,28,0.78) 38%, rgba(6,16,28,0.18) 72%, rgba(6,16,28,0.35) 100%)',
        }}
      />

      {/* Top right minimal utility strip (Medals + Language) */}
      <div className="relative z-10 flex justify-end items-center gap-2 p-6">
        <button
          type="button"
          onClick={onOpenCareer}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold tracking-wide bg-[#0c1d30]/90 text-[#e2eef8] border border-[#2a4a6b] hover:border-[#2dd4bf] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Award className="w-3.5 h-3.5 text-[#fbbf24]" />
          <span>
            {t(locale, 'BTN_CAREER')} ({unlockedMedals}/{totalMedals})
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleLocale}
          className="px-3.5 py-2 text-xs font-semibold tracking-wide bg-[#0c1d30]/90 text-[#e2eef8] border border-[#2a4a6b] hover:border-[#f97316] transition-colors cursor-pointer whitespace-nowrap"
        >
          {locale === 'en' ? 'ภาษาไทย (TH)' : 'English (EN)'}
        </button>
      </div>

      {/* Left-third negative-space title lockup & primary actions */}
      <div className="relative z-10 flex-1 flex items-center px-8 md:px-16 max-w-2xl">
        <div className="space-y-8">
          <div className="space-y-4">
            <svg
              viewBox="0 0 420 118"
              className="w-full max-w-[400px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.75)]"
              role="img"
              aria-label="Salt and Signal"
            >
              <g transform="translate(4, 10)">
                <polygon
                  points="32,4 58,20 58,68 32,84 6,68 6,20"
                  fill="#0b1b2d"
                  stroke="#f97316"
                  strokeWidth="2.5"
                />
                <polygon points="32,25 54,18 54,32" fill="#fbbf24" opacity="0.55" />
                <polygon points="32,25 10,18 10,32" fill="#2dd4bf" opacity="0.45" />
                <polygon points="26,64 29,28 35,28 38,64" fill="#eef4f8" />
                <rect x="27" y="42" width="10" height="6" fill="#f97316" />
                <circle cx="32" cy="24" r="4.5" fill="#fbbf24" />
                <path
                  d="M14 68 Q23 62 32 68 T50 68"
                  fill="none"
                  stroke="#2dd4bf"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>
              <text
                x="78"
                y="56"
                fill="#f8fafc"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontSize="52"
                letterSpacing="3"
              >
                SALT &amp; SIGNAL
              </text>
              <line x1="80" y1="68" x2="392" y2="68" stroke="#f97316" strokeWidth="2.5" />
              <line x1="80" y1="73" x2="255" y2="73" stroke="#2dd4bf" strokeWidth="1.5" />
              <text
                x="80"
                y="95"
                fill="#cbd5e1"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
                fontSize="11.5"
                letterSpacing="2"
              >
                THREE-FRONT PUZZLE TACTICS
              </text>
            </svg>

            <p className="text-base md:text-lg text-[#d7e5f0] max-w-md leading-relaxed">
              {t(locale, 'GAME_TAGLINE')}
            </p>
          </div>

          {/* Primary Menu Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-lg">
            {hasSave ? (
              <>
                <button
                  type="button"
                  data-start="true"
                  onClick={onContinue}
                  className="flex items-center justify-center gap-2.5 px-7 py-3.5 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-base tracking-wide transition-colors cursor-pointer whitespace-nowrap shadow-[0_6px_24px_rgba(249,115,22,0.35)]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t(locale, 'BTN_CONTINUE')}</span>
                </button>
                <button
                  type="button"
                  onClick={onStartNew}
                  className="flex items-center justify-center gap-2 px-5 py-3.5 bg-[#0e2238]/95 hover:bg-[#163250] text-[#eef4f8] font-semibold text-sm border border-[#2b4d6f] transition-colors cursor-pointer whitespace-nowrap"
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
                className="flex items-center justify-center gap-2.5 px-8 py-4 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-base tracking-wide transition-colors cursor-pointer whitespace-nowrap shadow-[0_6px_24px_rgba(249,115,22,0.35)]"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t(locale, 'BTN_START_NEW')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t(locale, 'BTN_SETTINGS')}
              className="flex items-center justify-center gap-2 px-5 py-3.5 bg-[#0b1929]/90 hover:bg-[#142a42] text-[#cbd5e1] font-semibold text-sm border border-[#233d58] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-4 h-4" />
              <span>{t(locale, 'BTN_SETTINGS')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom safe-margin flat borderless control hint */}
      <div className="relative z-10 px-8 md:px-16 pb-6 text-xs text-[#9cb4c9] tracking-wide">
        Enter / Space Start · Campaign &amp; Endless Mode · 108 Ancient Remnants · Mouse / Keyboard / Gamepad · EN / ไทย
      </div>
    </div>
  );
};
