import './style.css';
import Phaser from 'phaser';
import { audioManager } from './audio/AudioManager.js';
import { BattleScene } from './scenes/BattleScene.js';
import { HudOverlay } from './ui/HudOverlay.js';

const unlockAudioOnce = () => {
  audioManager.unlock();
};
window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

const battleScene = new BattleScene();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-root',
  width: 1280,
  height: 720,
  backgroundColor: '#141218',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [battleScene],
});

const hudRoot = document.getElementById('hud-root');
if (hudRoot) {
  const hud = new HudOverlay(hudRoot, battleScene);
  battleScene.setCallbacks({
    onStateUpdated: (state, sparringEnabled) => {
      hud.sync(state, sparringEnabled);
    },
  });
}

if (import.meta.env.DEV) {
  (window as unknown as { __TRIAD_GAME__?: Phaser.Game; __TRIAD_AUDIO__?: typeof audioManager }).__TRIAD_GAME__ = game;
  (window as unknown as { __TRIAD_AUDIO__?: typeof audioManager }).__TRIAD_AUDIO__ = audioManager;
}
