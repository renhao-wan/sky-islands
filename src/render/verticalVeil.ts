import type { Color } from 'three';
import { worldWrapConfig } from '../config';

export interface VeilState {
  /** 当前遮罩不透明度 0–1。 */
  opacity: number;
  /** 瞬移后强制满白的剩余时间，秒。 */
  hold: number;
}

export function createVeilState(): VeilState {
  return { opacity: 0, hold: 0 };
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/**
 * 推进云雾过渡。分两段：
 * 1. 接近循环底部时按高度线性变白 —— 玩家在瞬移发生前已经整屏被云气吞没；
 * 2. 瞬移那一帧锁满白，并在 fadeSeconds 秒内淡出 —— 看到的是
 *    「穿进云层，再从高空云气里落下来」，而不是画面整体跳一下。
 */
export function stepVeil(
  state: VeilState,
  y: number,
  wrapped: boolean,
  dt: number,
): void {
  const { bottom, veilRange, veilFadeSeconds } = worldWrapConfig;
  const bottomLevel = clamp01(1 - (y - bottom) / veilRange);
  if (wrapped) {
    state.hold = veilFadeSeconds;
  } else if (dt > 0) {
    state.hold = Math.max(0, state.hold - dt);
  }
  const fadeOut = veilFadeSeconds > 0 ? state.hold / veilFadeSeconds : 0;
  state.opacity = Math.max(bottomLevel, clamp01(fadeOut));
}

export interface VerticalVeil {
  update(dt: number, y: number, wrapped: boolean, color?: Color): void;
  dispose(): void;
}

/**
 * 全屏云雾层：盖住纵向循环的瞬移，层级在场景之上、开始界面与 HUD 之下。
 * 颜色跟当前雾色一致，白天偏蓝、夜晚偏暗，过渡时不会突然换色调。
 */
export function createVerticalVeil(container: HTMLElement): VerticalVeil {
  const layer = document.createElement('div');
  layer.style.cssText =
    'position:fixed;inset:0;z-index:8;pointer-events:none;' +
    'background:#d8dde4;opacity:0;';
  container.appendChild(layer);

  const state = createVeilState();
  let currentColor = '';
  let disposed = false;

  return {
    update(dt: number, y: number, wrapped: boolean, color?: Color): void {
      stepVeil(state, y, wrapped, dt);
      layer.style.opacity = state.opacity.toFixed(3);
      if (color) {
        const hex = `#${color.getHexString()}`;
        if (hex !== currentColor) {
          currentColor = hex;
          layer.style.background = hex;
        }
      }
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      layer.remove();
    },
  };
}
