import type { FirstPersonController } from '@lib/player/FirstPersonController';
import type { Arms } from '../../game/arms/Arms';
import type { Wishes } from '../../game/arms/Handling';

export const WEAPON_HELP = 'Left fire · Right aim · R reload · F lower · 1 2 3 weapon';

/** The mouse buttons and keys for weapons, while the player has the mouse captured. */
export function weaponControls(player: FirstPersonController, arms: Arms, guns: readonly string[], choose: (gun: string) => void) {
  const wishes: Wishes = { raised: true, aim: false, trigger: false };
  const listeners = new AbortController();
  const { signal } = listeners;
  const press = (down: boolean) => (event: MouseEvent) => {
    if (down && !player.locked) return;
    if (event.button === 0) wishes.trigger = down;
    if (event.button === 2) wishes.aim = down;
  };
  document.addEventListener('mousedown', press(true), { signal });
  document.addEventListener('mouseup', press(false), { signal });
  document.addEventListener('contextmenu', (event) => { if (player.locked) event.preventDefault(); }, { signal });
  document.addEventListener('pointerlockchange', () => { wishes.trigger = wishes.aim = false; }, { signal });
  document.addEventListener('keydown', (event) => {
    if (!player.locked || event.repeat) return;
    if (event.code === 'KeyR') arms.reload();
    if (event.code === 'KeyF') wishes.raised = !wishes.raised;
    const gun = guns[Number(event.code.replace('Digit', '')) - 1];
    if (gun) choose(gun);
  }, { signal });
  return { wishes, dispose: () => listeners.abort() };
}
