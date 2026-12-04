export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export interface Hud {
  setProgress(lit: number, total: number): void;
  setRings(passed: number, total: number): void;
  showCompletion(elapsedSeconds: number): void;
  dispose(): void;
}

export interface HudOptions {
  onResume?: () => void;
}

export function createHud(container: HTMLElement, options: HudOptions = {}): Hud {
  let lastLit = -1;
  let lastTotal = -1;
  let lastRingsPassed = -1;
  let lastRingsTotal = -1;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;

  const pillStyle = [
    'position:fixed',
    'right:20px',
    'z-index:20',
    'padding:8px 14px',
    'border-radius:999px',
    'background:rgba(10,18,28,0.55)',
    'color:#f5f7fa',
    'font:600 14px/1.4 system-ui,Segoe UI,Microsoft YaHei,sans-serif',
    'letter-spacing:2px',
    'pointer-events:none',
    'user-select:none',
  ].join(';');

  const progress = document.createElement('div');
  progress.textContent = '灯塔 0 / 0';
  progress.style.cssText = `${pillStyle};top:18px;`;
  container.appendChild(progress);

  const rings = document.createElement('div');
  rings.textContent = '飞行环 0 / 0';
  rings.style.cssText = `${pillStyle};top:62px;`;
  container.appendChild(rings);

  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:30',
    'display:none',
    // 遮罩本身点击穿透，保证 pointer lock 恢复后仍可操作；只有卡片可交互。
    'pointer-events:none',
    'opacity:0',
    'transition:opacity 0.5s ease',
    'align-items:center',
    'justify-content:center',
    'background:radial-gradient(circle at 50% 45%,rgba(24,44,66,0.35),rgba(8,14,22,0.72))',
    'font-family:system-ui,Segoe UI,Microsoft YaHei,sans-serif',
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'gap:14px',
    'padding:36px 52px',
    'border-radius:18px',
    'background:rgba(12,20,30,0.82)',
    'color:#f5f7fa',
    'box-shadow:0 20px 60px rgba(0,0,0,0.35)',
    'pointer-events:auto',
  ].join(';');

  const title = document.createElement('h2');
  title.textContent = '黎明到来';
  title.style.cssText = 'margin:0;font-size:34px;letter-spacing:10px;font-weight:600;';

  const subtitle = document.createElement('p');
  subtitle.textContent = '用时 00:00';
  subtitle.style.cssText = 'margin:0;font-size:15px;letter-spacing:2px;opacity:0.82;';

  const buttonStyle = [
    'padding:10px 26px',
    'border:1px solid rgba(255,207,138,0.65)',
    'border-radius:999px',
    'background:rgba(255,207,138,0.12)',
    'color:#ffcf8a',
    'font:600 15px/1.4 system-ui,Segoe UI,Microsoft YaHei,sans-serif',
    'letter-spacing:4px',
    'cursor:pointer',
  ].join(';');

  const hideOverlay = (): void => {
    overlay.style.opacity = '0';
    if (hideTimer !== null) {
      clearTimeout(hideTimer);
    }
    hideTimer = setTimeout(() => {
      overlay.style.display = 'none';
      hideTimer = null;
    }, 500);
  };

  const resumeButton = document.createElement('button');
  resumeButton.textContent = '继续飞行';
  resumeButton.style.cssText = buttonStyle;
  resumeButton.addEventListener('click', () => {
    hideOverlay();
    options.onResume?.();
  });

  const restartButton = document.createElement('button');
  restartButton.textContent = '再来一局';
  restartButton.style.cssText = buttonStyle;
  restartButton.addEventListener('click', () => location.reload());

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;align-items:center;gap:12px;margin-top:10px;';
  actions.append(resumeButton, restartButton);

  card.append(title, subtitle, actions);
  overlay.appendChild(card);
  container.appendChild(overlay);

  return {
    setProgress(lit: number, total: number): void {
      if (lit === lastLit && total === lastTotal) {
        return;
      }
      lastLit = lit;
      lastTotal = total;
      progress.textContent = `灯塔 ${lit} / ${total}`;
    },
    setRings(passed: number, total: number): void {
      if (passed === lastRingsPassed && total === lastRingsTotal) {
        return;
      }
      lastRingsPassed = passed;
      lastRingsTotal = total;
      rings.textContent = `飞行环 ${passed} / ${total}`;
    },
    showCompletion(elapsedSeconds: number): void {
      subtitle.textContent = `用时 ${formatElapsed(elapsedSeconds)}`;
      if (hideTimer !== null) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      overlay.style.display = 'flex';
      // 强制 reflow，确保 opacity 从 0 过渡到 1（spec 3.4 的 0.5 s 淡入）。
      void overlay.offsetWidth;
      overlay.style.opacity = '1';
    },
    dispose(): void {
      if (hideTimer !== null) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      progress.remove();
      rings.remove();
      overlay.remove();
    },
  };
}
