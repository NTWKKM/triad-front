import { HERO_DEFS, HERO_LIST, ORDER_META, RELIC_DEFS, SECTORS, SQUAD_PRESETS } from './data.js';
import { classifyEnemyIntent, computeSynergies, getUnitAt } from './engine.js';
import { actionIconSvg, heartIconSvg, heroPortraitSvg, orderIconSvg, triadCrestSvg } from './portraits.js';
import { spriteAtlas } from './sprites.js';
import type { BattleState, HeroClassId, PreviewSummary, RelicId, SelectedActionMode } from './types.js';

const TERRAIN_TIPS: Record<string, string> = {
  meadow: 'Meadow · Clear footing',
  stone: 'Flagstone · Clear footing',
  forest: 'Forest · Ignites into Wildfire (+1 dmg chain)',
  water: 'Water · Conducts Shock across pool',
  chasm: 'Abyss · Instant Drop KO on push',
  pillar: 'Pillar · Solid wall (+1 Slam dmg)',
  heartstone: 'Heartstone · Protect at all costs!',
};

const HAZARD_TIPS: Record<string, string> = {
  oil: 'Oil Slick · Ignites into Inferno (+1 dmg chain)',
  fire: 'Fire · Deals 1 burn dmg on entry/turn',
  bloom: 'Bloom · Heals Heroes +1 HP on entry/turn',
  cracked: 'Cracked · Second impact collapses to Abyss',
};

function heroPortraitHtml(cls: HeroClassId, size: number): string {
  const url = spriteAtlas.getPortraitUrl(cls);
  if (url) {
    const border = ORDER_META[HERO_DEFS[cls].order].color;
    return `<img class="hero-art-portrait" src="${url}" width="${size}" height="${size}" style="border-color:${border}" alt="" draggable="false" />`;
  }
  return heroPortraitSvg(cls, size);
}

export interface UiCallbacks {
  onStart: (squad: [HeroClassId, HeroClassId, HeroClassId]) => void;
  onSelectHero: (heroId: string) => void;
  onSelectAction: (mode: SelectedActionMode) => void;
  onEndTurn: () => void;
  onUndo: () => void;
  onResetTurn: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestartRun: () => void;
  onReturnTitle: () => void;
  onPickRelic: (relicId: RelicId | null) => void;
}

export class GameUI {
  private selectedSquad: [HeroClassId, HeroClassId, HeroClassId] = [...SQUAD_PRESETS[0]!.squad];
  private titleEl: HTMLElement;
  private hudEl: HTMLElement;
  private modalEl: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer: number | null = null;
  private isMuted = false;
  private showGuide = false;

  toggleGuide(): void {
    this.showGuide = !this.showGuide;
  }

  isGuideOpen(): boolean {
    return this.showGuide;
  }

  constructor(private root: HTMLElement, private cb: UiCallbacks) {
    this.root.innerHTML = `
      <div class="screen-title" data-screen="title"></div>
      <div class="hud-layer" data-screen="hud"></div>
      <div class="modal-layer" data-screen="modal"></div>
      <div class="toast-banner" aria-live="polite"></div>
    `;
    this.titleEl = this.root.querySelector('.screen-title')!;
    this.hudEl = this.root.querySelector('.hud-layer')!;
    this.modalEl = this.root.querySelector('.modal-layer')!;
    this.toastEl = this.root.querySelector('.toast-banner')!;
    this.renderTitle();
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
  }

  getSelectedSquad(): [HeroClassId, HeroClassId, HeroClassId] {
    return [...this.selectedSquad] as [HeroClassId, HeroClassId, HeroClassId];
  }

  refreshTitlePortraits(): void {
    this.renderTitle();
  }

  showToast(text: string): void {
    if (!text) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.add('visible');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 1800);
  }

  private renderTitle(): void {
    const syn = computeSynergies(this.selectedSquad);
    const activePerk = syn.triadHarmony
      ? 'Triad Harmony: Slams, Chains & Drops grant +1 Shield and ×1.5 Score'
      : syn.aegisDawn
      ? 'Aegis Dawn: Heroes begin each isle with +1 Shield'
      : syn.livingSoil
      ? 'Living Soil: Bloom & Forest grant +1 Move and heal'
      : 'Overclock: First Shock or Swap each turn deals +1 dmg';

    this.titleEl.innerHTML = `
      <div class="title-backdrop-wrap">
        <img class="title-bg-img" src="./assets/art/title_sky_citadel.jpg" alt="" referrerpolicy="no-referrer" />
        <div class="title-scrim"></div>
      </div>
      <main class="title-content">
        <div class="title-lockup">
          ${triadCrestSvg(58)}
          <div class="title-text-group">
            <h1 class="title-heading">Triad Front</h1>
            <p class="title-sub">Shattered Isles</p>
          </div>
        </div>

        <div class="squad-picker" role="group" aria-label="Choose your squad">
          <div class="preset-row">
            ${SQUAD_PRESETS.map((p) => {
              const isSel =
                p.squad[0] === this.selectedSquad[0] &&
                p.squad[1] === this.selectedSquad[1] &&
                p.squad[2] === this.selectedSquad[2];
              return `<button type="button" class="preset-btn ${isSel ? 'active' : ''}" data-preset="${p.id}">
                <span class="preset-name">${p.name}</span>
                <span class="preset-desc">${p.desc}</span>
              </button>`;
            }).join('')}
          </div>
          <div class="roster-preview">
            ${this.selectedSquad
              .map((cls, slotIdx) => {
                const def = HERO_DEFS[cls];
                return `<button type="button" class="roster-slot" data-cycle-slot="${slotIdx}" title="Click to swap hero">
                  ${heroPortraitHtml(cls, 48)}
                  <div class="roster-slot-meta">
                    <span class="roster-name">${def.name}</span>
                    <span class="roster-order" style="color:${ORDER_META[def.order].soft}">${ORDER_META[def.order].name} · ${def.role}</span>
                  </div>
                </button>`;
              })
              .join('')}
          </div>
          <p class="synergy-caption">${activePerk}</p>
        </div>

        <div class="title-cta-row">
          <button type="button" class="btn-primary-play" data-start="true">Play</button>
          <button type="button" class="btn-icon-square title-mute" data-action="mute" aria-label="${this.isMuted ? 'Unmute audio' : 'Mute audio'}">
            ${actionIconSvg(this.isMuted ? 'mute' : 'unmute', 18)}
          </button>
        </div>
      </main>
      <p class="title-hint">Click Tile Move · 1–3 Skills · Space End Turn · U Undo · Z Reset · P Pause</p>
    `;

    this.titleEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = SQUAD_PRESETS.find((x) => x.id === btn.dataset.preset);
        if (preset) {
          this.selectedSquad = [...preset.squad];
          this.renderTitle();
        }
      });
    });

    this.titleEl.querySelectorAll<HTMLButtonElement>('[data-cycle-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cycleSlot);
        const cur = this.selectedSquad[idx]!;
        const nextIdx = (HERO_LIST.indexOf(cur) + 1) % HERO_LIST.length;
        // Pick first hero not already in another slot
        let candidate: HeroClassId = HERO_LIST[nextIdx]!;
        for (let step = 0; step < HERO_LIST.length; step++) {
          const check = HERO_LIST[(nextIdx + step) % HERO_LIST.length]!;
          if (!this.selectedSquad.includes(check) || check === cur) {
            candidate = check;
            break;
          }
        }
        this.selectedSquad[idx] = candidate;
        this.renderTitle();
      });
    });

    this.titleEl.querySelector<HTMLButtonElement>('[data-start="true"]')?.addEventListener('click', (e) => {
      e.currentTarget && (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onStart(this.getSelectedSquad());
    });

    this.titleEl.querySelector<HTMLButtonElement>('[data-action="mute"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onToggleMute();
      this.renderTitle();
    });
  }

  sync(state: BattleState, preview: PreviewSummary | null): void {
    // Mirror exact game state machine on body dataset
    if (state.phase === 'title') {
      document.body.dataset.state = 'title';
      this.titleEl.classList.remove('hidden');
      this.hudEl.classList.add('hidden');
      this.modalEl.classList.add('hidden');
      return;
    }

    this.titleEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');

    if (state.phase === 'paused') {
      document.body.dataset.state = 'paused';
    } else if (state.phase === 'victory' || state.phase === 'defeat') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }

    this.renderHud(state, preview);
    this.renderModal(state);
  }

  private renderHud(state: BattleState, preview: PreviewSummary | null): void {
    const aliveHeroes = state.units.filter((u) => u.team === 'player' && u.hp > 0);
    const aliveEnemies = state.units.filter((u) => u.team === 'enemy' && u.hp > 0);
    const selectedHero = aliveHeroes.find((u) => u.id === state.selectedUnitId) ?? aliveHeroes[0] ?? null;
    const allHeroesDone = aliveHeroes.every((h) => h.acted);

    const heartGems = Array.from({ length: state.heartstoneMaxHp }, (_, i) => heartIconSvg(i < state.heartstoneHp, 17)).join('');

    const synItems: string[] = [];
    if (state.synergies.triadHarmony) {
      synItems.push(`<div class="syn-chip harmony" title="Slams, Chains & Drops grant +1 Shield and ×1.5 Score">
        ${triadCrestSvg(18)} <span>Harmony</span>
      </div>`);
    }
    if (state.synergies.aegisDawn) {
      synItems.push(`<div class="syn-chip" title="Heroes begin each isle with +1 Shield">
        ${orderIconSvg('sunward', 16)} <span>Aegis</span>
      </div>`);
    }
    if (state.synergies.livingSoil) {
      synItems.push(`<div class="syn-chip" title="Bloom & Forest grant +1 Move and heal">
        ${orderIconSvg('verdant', 16)} <span>Living Soil</span>
      </div>`);
    }
    if (state.synergies.overclock) {
      synItems.push(`<div class="syn-chip" title="First Shock or Swap deals +1 dmg">
        ${orderIconSvg('clockwork', 16)} <span>Overclock</span>
      </div>`);
    }

    const relicHtml = state.relics
      .map((id) => {
        const r = RELIC_DEFS[id];
        return `<div class="relic-pip" title="${r.name}: ${r.effect}" style="border-color:${r.accent}">
          <span class="relic-dot" style="background:${r.accent}"></span>
          <span>${r.name}</span>
        </div>`;
      })
      .join('');

    let skillButtonsHtml = '';
    if (selectedHero && selectedHero.heroClass) {
      const def = HERO_DEFS[selectedHero.heroClass];
      skillButtonsHtml = `
        <button type="button" class="skill-btn ${state.actionMode === 'move' ? 'active' : ''}" data-mode="move" ${selectedHero.moved || state.isEnemyActing ? 'disabled' : ''}>
          <span class="skill-top"><kbd>1</kbd> Move</span>
          <span class="skill-role">${selectedHero.moved ? 'Done' : `${selectedHero.moveRange} tiles`}</span>
        </button>
        ${def.skills
          .map((sk, idx) => {
            const m: SelectedActionMode = idx === 0 ? 'skill0' : 'skill1';
            const disabled = selectedHero.acted || state.isEnemyActing;
            return `<button type="button" class="skill-btn ${state.actionMode === m ? 'active' : ''}" data-mode="${m}" ${disabled ? 'disabled' : ''}>
              <span class="skill-top"><kbd>${idx + 2}</kbd> ${sk.name}</span>
              <span class="skill-role">${selectedHero.acted ? 'Used' : sk.shortRole}</span>
            </button>`;
          })
          .join('')}
      `;
    }

    const previewStrip =
      preview?.valid && preview.summaryText
        ? `<div class="preview-strip ${preview.friendlyFire || preview.heartstoneDanger ? 'danger' : ''}">${preview.summaryText}</div>`
        : state.isEnemyActing
        ? `<div class="preview-strip enemy-turn">Enemy Turn</div>`
        : '';

    const riftCount = state.pendingSpawns.length;
    const hoverPos = state.hoverPos;
    let inspectorHtml = '';
    if (hoverPos && state.phase === 'playing') {
      const tile = state.grid[hoverPos.y]?.[hoverPos.x];
      const hoveredUnit = getUnitAt(state.units, hoverPos.x, hoverPos.y);
      const riftHere = state.pendingSpawns.find((s) => s.x === hoverPos.x && s.y === hoverPos.y);
      if (tile && (hoveredUnit || riftHere || tile.hazard !== 'none' || tile.terrain === 'water' || tile.terrain === 'forest' || tile.terrain === 'pillar' || tile.terrain === 'chasm' || tile.terrain === 'heartstone')) {
        const lines: string[] = [];
        if (hoveredUnit) {
          const hpLine = hoveredUnit.shield > 0
            ? `${hoveredUnit.hp}/${hoveredUnit.maxHp} HP · ${hoveredUnit.shield} Shield`
            : `${hoveredUnit.hp}/${hoveredUnit.maxHp} HP`;
          lines.push(`<strong class="insp-title ${hoveredUnit.team === 'enemy' ? 'enemy' : 'ally'}">${hoveredUnit.name}</strong>`);
          lines.push(`<span class="insp-sub">${hpLine}</span>`);
          if (hoveredUnit.team === 'enemy' && hoveredUnit.intent) {
            const clsStatus = classifyEnemyIntent(state, hoveredUnit);
            const tag =
              clsStatus === 'heartstone'
                ? ' · Threat: Heartstone!'
                : clsStatus === 'enemy_ff'
                ? ' · Hits Foe!'
                : clsStatus === 'miss'
                ? ' · Deflected'
                : '';
            lines.push(`<span class="insp-intent">${hoveredUnit.intent.label} (${hoveredUnit.intent.damage} dmg)${tag}</span>`);
          }
        }
        if (riftHere) {
          lines.push(`<span class="insp-rift">Spawn Rift · Stand or push unit here to Block (-1 dmg, +20)</span>`);
        }
        if (tile.hazard !== 'none' && HAZARD_TIPS[tile.hazard]) {
          lines.push(`<span class="insp-rule">${HAZARD_TIPS[tile.hazard]}</span>`);
        } else if (TERRAIN_TIPS[tile.terrain]) {
          lines.push(`<span class="insp-rule">${TERRAIN_TIPS[tile.terrain]}</span>`);
        }
        inspectorHtml = `<div class="tile-inspector" role="status">${lines.join('')}</div>`;
      }
    }

    this.hudEl.innerHTML = `
      <header class="hud-top-bar">
        <div class="hud-cluster">
          <div class="sector-readout">
            <span class="kicker">Isle ${state.sectorIndex + 1} / ${SECTORS.length}</span>
            <strong class="sector-name">${state.sectorName}</strong>
          </div>
          <div class="stat-divider"></div>
          <div class="turn-readout">
            <span class="kicker">Turn</span>
            <strong class="num-lg">${state.turn}</strong>
          </div>
        </div>

        <div class="hud-cluster center-cluster">
          <div class="heart-readout" aria-label="Heartstone HP ${state.heartstoneHp} of ${state.heartstoneMaxHp}">
            <span class="kicker">Heartstone</span>
            <div class="heart-row">${heartGems}</div>
          </div>
          <div class="stat-divider"></div>
          <div class="enemy-count-readout">
            <span class="kicker">Foes${riftCount > 0 ? ' + Rift' : ''}</span>
            <strong class="num-lg danger-num">${aliveEnemies.length}${riftCount > 0 ? `<small class="rift-num"> +${riftCount}</small>` : ''}</strong>
          </div>
        </div>

        <div class="hud-cluster utility-cluster">
          <div class="score-readout">
            <span class="kicker">Score</span>
            <strong class="num-md">${Math.round(state.stats.score)}</strong>
          </div>
          <button type="button" class="btn-icon-square" data-action="undo" title="Undo last step (U)" aria-label="Undo last step" ${state.undoStack.length === 0 || state.isEnemyActing ? 'disabled' : ''}>
            ${actionIconSvg('undo', 16)}
          </button>
          <button type="button" class="btn-icon-square" data-action="reset" title="Reset turn (${state.resetsLeft} left) (Z)" aria-label="Reset turn" ${state.resetsLeft <= 0 || state.isEnemyActing ? 'disabled' : ''}>
            ${actionIconSvg('reset', 16)}
            <span class="reset-count">${state.resetsLeft}</span>
          </button>
          <button type="button" class="btn-icon-square" data-action="guide" title="Tactical Guide (H)" aria-label="Toggle tactical guide">
            <span class="guide-glyph">?</span>
          </button>
          <button type="button" class="btn-icon-square" data-action="mute" title="Toggle audio (M)" aria-label="${this.isMuted ? 'Unmute audio' : 'Mute audio'}">
            ${actionIconSvg(this.isMuted ? 'mute' : 'unmute', 16)}
          </button>
          <button type="button" class="btn-icon-square" data-action="pause" title="Pause (P)" aria-label="Pause game">
            ${actionIconSvg('pause', 16)}
          </button>
        </div>
      </header>

      <aside class="hud-left-strip" aria-label="Active synergies and relics">
        ${synItems.join('')}
        ${relicHtml}
        ${inspectorHtml}
      </aside>

      <footer class="hud-bottom-area">
        ${previewStrip}
        <div class="tactical-dock">
          <div class="hero-tabs" role="group" aria-label="Squad">
            ${aliveHeroes
              .map((h) => {
                const active = selectedHero?.id === h.id;
                const pips = Array.from(
                  { length: h.maxHp },
                  (_, i) => `<i class="hp-pip ${i < h.hp ? 'full' : ''}"></i>`
                ).join('');
                return `<button type="button" class="hero-tab ${active ? 'active' : ''} ${h.acted ? 'done' : ''}" data-hero="${h.id}">
                  ${heroPortraitHtml(h.heroClass!, 40)}
                  <div class="hero-tab-info">
                    <span class="hero-tab-name">${h.name.split(' ').pop()}</span>
                    <div class="hero-tab-pips">${pips}</div>
                  </div>
                  ${!h.acted ? '<span class="ready-mark" aria-hidden="true"></span>' : ''}
                </button>`;
              })
              .join('')}
          </div>

          <div class="skills-strip" role="group" aria-label="Actions">
            ${skillButtonsHtml}
          </div>

          <button type="button" class="btn-end-turn ${allHeroesDone ? 'pulse-ready' : ''}" data-action="end-turn" ${state.isEnemyActing ? 'disabled' : ''}>
            <span>End Turn</span>
            <kbd>Space</kbd>
          </button>
        </div>
      </footer>
    `;

    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-hero]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        this.cb.onSelectHero(btn.dataset.hero!);
      });
    });

    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        this.cb.onSelectAction(btn.dataset.mode as SelectedActionMode);
      });
    });

    this.hudEl.querySelector<HTMLButtonElement>('[data-action="end-turn"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onEndTurn();
    });
    this.hudEl.querySelector<HTMLButtonElement>('[data-action="undo"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onUndo();
    });
    this.hudEl.querySelector<HTMLButtonElement>('[data-action="reset"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onResetTurn();
    });
    this.hudEl.querySelector<HTMLButtonElement>('[data-action="guide"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.showGuide = !this.showGuide;
      this.renderModal(state);
    });
    this.hudEl.querySelector<HTMLButtonElement>('[data-action="mute"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onToggleMute();
    });
    this.hudEl.querySelector<HTMLButtonElement>('[data-action="pause"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.cb.onTogglePause();
    });
  }

  private renderModal(state: BattleState): void {
    if (this.showGuide && state.phase === 'playing') {
      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
        <div class="modal-card guide-card" role="dialog" aria-labelledby="guide-title">
          <div class="modal-head">
            <span class="modal-kicker">Tactical Field Guide</span>
            <h2 id="guide-title" class="modal-title">Combat Rules &amp; Combos</h2>
          </div>
          <div class="guide-grid">
            <div class="guide-item"><strong>Wall &amp; Unit Slam</strong><span>Push a unit into a pillar, edge, or another unit for +1 dmg each.</span></div>
            <div class="guide-item"><strong>Abyss Drop KO</strong><span>Push non-boss foes off the island or into a chasm for instant KO.</span></div>
            <div class="guide-item"><strong>Spawn Rift Block</strong><span>Stand or push any unit on a glowing purple rift to block emerging foes (-1 dmg, +20 score).</span></div>
            <div class="guide-item"><strong>Oil + Fire Chain</strong><span>Ignite oil or forest tiles to chain Inferno across connected pools.</span></div>
            <div class="guide-item"><strong>Water + Shock</strong><span>Shock hits every unit touching the same connected water canal.</span></div>
            <div class="guide-item"><strong>Redirect Fire (FF)</strong><span>Push enemies so their green-lit attack strikes their own allies instead!</span></div>
          </div>
          <button type="button" class="btn-primary-play" data-modal="close-guide">Back to Battle</button>
        </div>
      `;
      this.modalEl.querySelector('[data-modal="close-guide"]')?.addEventListener('click', () => {
        this.showGuide = false;
        this.renderModal(state);
      });
      return;
    }

    if (state.phase === 'reward') {
      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
        <div class="modal-card reward-card" role="dialog" aria-labelledby="reward-title">
          <div class="modal-head">
            <span class="modal-kicker">Isle Cleared</span>
            <h2 id="reward-title" class="modal-title">Choose a Relic</h2>
          </div>
          <div class="relic-grid">
            ${state.rewardChoices
              .map((id) => {
                const r = RELIC_DEFS[id];
                return `<button type="button" class="relic-card" data-relic="${id}">
                  <span class="relic-emblem" style="background:${r.accent}"></span>
                  <strong class="relic-name">${r.name}</strong>
                  <span class="relic-effect">${r.effect}</span>
                </button>`;
              })
              .join('')}
          </div>
          <button type="button" class="btn-secondary" data-relic-skip="true">Skip &amp; Restore +2 Heartstone</button>
        </div>
      `;
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-relic]').forEach((btn) => {
        btn.addEventListener('click', () => this.cb.onPickRelic(btn.dataset.relic as RelicId));
      });
      this.modalEl.querySelector<HTMLButtonElement>('[data-relic-skip]')?.addEventListener('click', () => {
        this.cb.onPickRelic(null);
      });
      return;
    }

    if (state.phase === 'paused') {
      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
        <div class="modal-card pause-card" role="dialog" aria-labelledby="pause-title">
          <h2 id="pause-title" class="modal-title">Paused</h2>
          <div class="modal-stats">
            <div><span>Isle</span><strong>${state.sectorIndex + 1} / ${SECTORS.length}</strong></div>
            <div><span>Turn</span><strong>${state.turn}</strong></div>
            <div><span>Score</span><strong>${Math.round(state.stats.score)}</strong></div>
          </div>
          <div class="modal-actions-col">
            <button type="button" class="btn-primary-play full" data-modal="resume">Resume</button>
            <button type="button" class="btn-secondary full" data-modal="restart">Restart Run</button>
            <button type="button" class="btn-ghost full" data-modal="title">Return to Title</button>
          </div>
        </div>
      `;
      this.modalEl.querySelector('[data-modal="resume"]')?.addEventListener('click', () => this.cb.onTogglePause());
      this.modalEl.querySelector('[data-modal="restart"]')?.addEventListener('click', () => this.cb.onRestartRun());
      this.modalEl.querySelector('[data-modal="title"]')?.addEventListener('click', () => this.cb.onReturnTitle());
      return;
    }

    if (state.phase === 'victory' || state.phase === 'defeat') {
      const isWin = state.phase === 'victory';
      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
        ${isWin ? '<img class="victory-bg-img" src="./assets/art/victory_sanctuary.jpg" alt="" referrerpolicy="no-referrer" />' : ''}
        <div class="modal-card end-card ${isWin ? 'victory' : 'defeat'}" role="dialog" aria-labelledby="end-title">
          <span class="modal-kicker">${isWin ? 'Sanctuary Restored' : 'Heartstone Shattered'}</span>
          <h2 id="end-title" class="modal-title">${isWin ? 'Victory' : 'Defeat'}</h2>
          <div class="end-stats-grid">
            <div class="end-stat"><span>Isles</span><strong>${state.stats.sectorsCleared} / ${SECTORS.length}</strong></div>
            <div class="end-stat"><span>Slams</span><strong>${state.stats.slams}</strong></div>
            <div class="end-stat"><span>Chains</span><strong>${state.stats.chainReactions}</strong></div>
            <div class="end-stat"><span>Drops</span><strong>${state.stats.abyssDrops}</strong></div>
            <div class="end-stat"><span>Score</span><strong>${Math.round(state.stats.score)}</strong></div>
            <div class="end-stat"><span>Best</span><strong>${Math.round(state.stats.bestScore)}</strong></div>
          </div>
          <div class="modal-actions-row">
            <button type="button" class="btn-primary-play" data-start="true">Play Again</button>
            <button type="button" class="btn-secondary" data-modal="title">Title</button>
          </div>
        </div>
      `;
      this.modalEl.querySelector('[data-start="true"]')?.addEventListener('click', () => this.cb.onRestartRun());
      this.modalEl.querySelector('[data-modal="title"]')?.addEventListener('click', () => this.cb.onReturnTitle());
      return;
    }

    this.modalEl.classList.add('hidden');
    this.modalEl.innerHTML = '';
  }
}
