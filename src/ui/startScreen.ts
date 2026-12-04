import type { GliderController } from '../player/GliderController';

export function setupStartScreen(
  controller: GliderController,
  onStart?: () => void,
  shouldShowOnUnlock?: () => boolean,
): void {
  const screen = document.getElementById('start-screen');
  if (!screen) {
    throw new Error('缺少 #start-screen 遮罩');
  }
  const hint = document.getElementById('start-hint');
  let started = false;

  const showLockError = (): void => {
    if (hint) {
      hint.textContent = '无法锁定鼠标，请再点一次或检查浏览器权限';
    }
  };
  const clearHint = (): void => {
    if (hint) {
      hint.textContent = '';
    }
  };

  screen.addEventListener('click', () => {
    clearHint();
    controller.lock();
  });
  document.addEventListener('pointerlockerror', showLockError);
  controller.controls.addEventListener('lock', () => {
    clearHint();
    screen.classList.add('hidden');
    if (!started) {
      started = true;
      onStart?.();
    }
  });
  controller.controls.addEventListener('unlock', () => {
    if (shouldShowOnUnlock && !shouldShowOnUnlock()) {
      return;
    }
    screen.classList.remove('hidden');
  });
}
