import type { HeroClassId, OrderId } from './types.js';

export function triadCrestSvg(size = 56): string {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="#1E1A16" stroke="#E2C896" stroke-width="2"/>
      <circle cx="32" cy="32" r="22" stroke="#E2C896" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="3 3"/>
      <path d="M32 10L49 41H15L32 10Z" fill="#2A241E" stroke="#F4E9D2" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="32" cy="18" r="5" fill="#E29A30" stroke="#1E1A16" stroke-width="1.8"/>
      <circle cx="21" cy="38" r="5" fill="#44A86B" stroke="#1E1A16" stroke-width="1.8"/>
      <circle cx="43" cy="38" r="5" fill="#3D96C9" stroke="#1E1A16" stroke-width="1.8"/>
      <circle cx="32" cy="32" r="3.5" fill="#F7D89C"/>
    </svg>
  `;
}

export function orderIconSvg(order: OrderId, size = 16): string {
  if (order === 'sunward') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="5" fill="#E29A30" stroke="#1D1A17" stroke-width="1.6"/>
      <path d="M12 2V5M12 19V22M2 12H5M19 12H22M4.9 4.9L7.1 7.1M16.9 16.9L19.1 19.1M19.1 4.9L16.9 7.1M7.1 16.9L4.9 19.1" stroke="#F7D89C" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }
  if (order === 'verdant') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M19 4C11 4 5 10 5 19C14 19 20 13 19 4Z" fill="#44A86B" stroke="#1D1A17" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M6 18L15 9" stroke="#D5F5E1" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="5.5" fill="#3D96C9" stroke="#1D1A17" stroke-width="1.6"/>
    <path d="M12 3V6M12 18V21M3 12H6M18 12H21M5.6 5.6L7.8 7.8M16.2 16.2L18.4 18.4M18.4 5.6L16.2 7.8M7.8 16.2L5.6 18.4" stroke="#A4D7F4" stroke-width="2" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="2" fill="#EBF6FC"/>
  </svg>`;
}

export function heroPortraitSvg(cls: HeroClassId, size = 44): string {
  switch (cls) {
    case 'vanguard':
      return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#2A231B" stroke="#E29A30" stroke-width="2"/>
        <path d="M13 38C13 30 18 26 24 26C30 26 35 30 35 38" fill="#B6761E" stroke="#171412" stroke-width="2"/>
        <path d="M24 11C29 11 32 15 32 20V25H16V20C16 15 19 11 24 11Z" fill="#E9D6B0" stroke="#171412" stroke-width="2"/>
        <path d="M18 18H30V21H18V18Z" fill="#24201C"/>
        <path d="M24 6L28 12H20L24 6Z" fill="#E29A30" stroke="#171412" stroke-width="1.6"/>
        <path d="M30 24L38 26V35C38 39 34 41 34 41C34 41 30 39 30 35V24Z" fill="#E29A30" stroke="#171412" stroke-width="1.8"/>
        <circle cx="34" cy="32" r="2.2" fill="#FFF3D1"/>
      </svg>`;
    case 'sunblade':
      return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#2A2018" stroke="#F08A3A" stroke-width="2"/>
        <path d="M11 39L20 26H28L37 39H11Z" fill="#C9592C" stroke="#171412" stroke-width="2"/>
        <circle cx="24" cy="18" r="7" fill="#F2DEC0" stroke="#171412" stroke-width="2"/>
        <path d="M16 16L24 8L32 16" fill="#E29A30" stroke="#171412" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M34 11L39 14L29 33L26 30L34 11Z" fill="#F7C45C" stroke="#171412" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
    case 'warden':
      return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#1B2620" stroke="#44A86B" stroke-width="2"/>
        <path d="M12 39C14 30 19 25 24 25C29 25 34 30 36 39H12Z" fill="#2F7D4E" stroke="#171412" stroke-width="2"/>
        <path d="M15 21C15 13 20 9 24 9C28 9 33 13 33 21L24 26L15 21Z" fill="#44A86B" stroke="#171412" stroke-width="2"/>
        <circle cx="21" cy="20" r="1.8" fill="#E9F7EE"/>
        <circle cx="27" cy="20" r="1.8" fill="#E9F7EE"/>
        <path d="M12 13L18 11M36 13L30 11" stroke="#A7E0BC" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    case 'archer':
      return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#1C2820" stroke="#6AC47E" stroke-width="2"/>
        <path d="M14 39L20 26H28L34 39H14Z" fill="#3B8754" stroke="#171412" stroke-width="2"/>
        <circle cx="23" cy="19" r="6.5" fill="#EEDBC1" stroke="#171412" stroke-width="2"/>
        <path d="M14 16L25 10L31 18" fill="#2B613E" stroke="#171412" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M35 12C40 19 40 29 35 36" stroke="#D9A86C" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M29 24H41" stroke="#F4E9D2" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'sapper':
      return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#19232C" stroke="#3D96C9" stroke-width="2"/>
        <path d="M13 39C14 30 19 26 24 26C29 26 34 30 35 39H13Z" fill="#2D6E96" stroke="#171412" stroke-width="2"/>
        <circle cx="24" cy="19" r="7.5" fill="#D4E8F5" stroke="#171412" stroke-width="2"/>
        <rect x="16" y="16" width="16" height="6" rx="3" fill="#1C2A35" stroke="#3D96C9" stroke-width="1.6"/>
        <circle cx="20.5" cy="19" r="2" fill="#7CE0FF"/>
        <circle cx="27.5" cy="19" r="2" fill="#7CE0FF"/>
        <path d="M24 11V6" stroke="#A4D7F4" stroke-width="2" stroke-linecap="round"/>
        <circle cx="24" cy="6" r="2.2" fill="#7CE0FF"/>
      </svg>`;
    case 'mortar':
      return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#1B222A" stroke="#5FB0DE" stroke-width="2"/>
        <rect x="12" y="26" width="24" height="12" rx="4" fill="#3D96C9" stroke="#171412" stroke-width="2"/>
        <path d="M19 26L28 11L36 16L27 30Z" fill="#5D6F7D" stroke="#171412" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="17" cy="32" r="4" fill="#D6A954" stroke="#171412" stroke-width="1.8"/>
        <circle cx="31" cy="32" r="4" fill="#D6A954" stroke="#171412" stroke-width="1.8"/>
        <circle cx="32" cy="13.5" r="2.5" fill="#7CE0FF"/>
      </svg>`;
  }
}

export function heartIconSvg(filled: boolean, size = 18): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 2L19 9L12 22L5 9L12 2Z" fill="${filled ? '#F2B950' : '#2C2622'}" stroke="${filled ? '#1D1A17' : '#6A5E52'}" stroke-width="1.8" stroke-linejoin="round"/>
    ${filled ? '<path d="M12 5L16 9L12 17L8 9L12 5Z" fill="#FFF0C4" fill-opacity="0.7"/>' : ''}
  </svg>`;
}

export function actionIconSvg(kind: 'move' | 'undo' | 'reset' | 'mute' | 'unmute' | 'pause' | 'sword' | 'wait', size = 16): string {
  switch (kind) {
    case 'move':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
    case 'undo':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;
    case 'reset':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;
    case 'mute':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M23 9l-6 6M17 9l6 6"/></svg>`;
    case 'unmute':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
    case 'pause':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="8" y1="5" x2="8" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/></svg>`;
    case 'sword':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6M16 16l4 4M19 21l2-2"/></svg>`;
    case 'wait':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
  }
}
