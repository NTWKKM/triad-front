import { useEffect, useRef, useState } from 'react';

export interface GamepadActions {
  onMoveCursor: (dx: number, dy: number) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onCycleUnit: (dir: 1 | -1) => void;
  onCycleWeapon: () => void;
  onEndTurn: () => void;
  onPause: () => void;
  enabled: boolean;
}

/**
 * Full HTML5 Gamepad API polling hook with edge-triggered button actions
 * and repeat-throttled D-pad / Left Stick navigation for Steam Deck / Xbox / PS controllers.
 */
export function useGamepad(actions: GamepadActions): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    const prevButtons: boolean[] = [];
    let lastStickMoveMs = 0;
    let rafId = 0;

    const onConnect = () => setConnected(true);
    const onDisconnect = () => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      setConnected(pads.length > 0);
    };

    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);

    const poll = (now: number) => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected) ?? null;

      if (pad && actionsRef.current.enabled) {
        const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
        const justPressed = (idx: number) => btn(idx) && !prevButtons[idx];

        // D-pad (12=Up, 13=Down, 14=Left, 15=Right) + Left Stick (axes 0, 1)
        let dx = 0;
        let dy = 0;
        if (btn(14) || (pad.axes[0] ?? 0) < -0.55) dx = -1;
        else if (btn(15) || (pad.axes[0] ?? 0) > 0.55) dx = 1;
        if (btn(12) || (pad.axes[1] ?? 0) < -0.55) dy = -1;
        else if (btn(13) || (pad.axes[1] ?? 0) > 0.55) dy = 1;

        if ((dx !== 0 || dy !== 0) && now - lastStickMoveMs > 165) {
          actionsRef.current.onMoveCursor(dx, dy);
          lastStickMoveMs = now;
        }

        if (justPressed(0)) actionsRef.current.onConfirm(); // A / Cross
        if (justPressed(1)) actionsRef.current.onCancel(); // B / Circle
        if (justPressed(2)) actionsRef.current.onCycleWeapon(); // X / Square
        if (justPressed(3)) actionsRef.current.onEndTurn(); // Y / Triangle
        if (justPressed(4)) actionsRef.current.onCycleUnit(-1); // LB
        if (justPressed(5)) actionsRef.current.onCycleUnit(1); // RB
        if (justPressed(9)) actionsRef.current.onPause(); // Start

        for (let i = 0; i < pad.buttons.length; i++) {
          prevButtons[i] = btn(i);
        }
      }

      rafId = window.requestAnimationFrame(poll);
    };

    rafId = window.requestAnimationFrame(poll);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  return { connected };
}
