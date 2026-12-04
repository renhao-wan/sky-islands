import type { LighthousePhase } from '../lighthouse/gameState';
import type { GliderController } from '../player/GliderController';

// 通关面板打开时，解锁指针不应再弹开始遮罩（面板本身已有入口）；
// 面板关闭（点了「继续飞行」）后再次解锁，需要开始遮罩作为重新锁定的入口。
export function shouldShowOnUnlock(
  phase: LighthousePhase,
  completionPanelOpen = true,
): boolean {
  if (phase !== 'completed') {
    return true;
  }
  return !completionPanelOpen;
}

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
    // 锁定失败时确保开始遮罩可见，否则玩家会失去重新锁定的入口。
    screen.classList.remove('hidden');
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
