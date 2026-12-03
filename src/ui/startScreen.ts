import type { GliderController } from '../player/GliderController';

export function setupStartScreen(controller: GliderController): void {
  const screen = document.getElementById('start-screen');
  if (!screen) {
    throw new Error('缺少 #start-screen 遮罩');
  }

  screen.addEventListener('click', () => controller.lock());
  controller.controls.addEventListener('lock', () => screen.classList.add('hidden'));
  controller.controls.addEventListener('unlock', () => screen.classList.remove('hidden'));
}
