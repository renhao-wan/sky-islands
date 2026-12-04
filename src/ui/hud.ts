export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export interface Hud {
  setProgress(lit: number, total: number): void;
  showCompletion(elapsedSeconds: number): void;
  dispose(): void;
}

export function createHud(container: HTMLElement): Hud {
  let lastLit = -1;
  let lastTotal = -1;

  const progress = document.createElement('div');
  progress.textContent = '灯塔 0 / 0';
  progress.style.cssText = [
    'position:fixed',
    'top:18px',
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
  container.appendChild(progress);

  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:30',
    'display:none',
    'pointer-events:auto',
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
  ].join(';');

  const title = document.createElement('h2');
  title.textContent = '黎明到来';
  title.style.cssText = 'margin:0;font-size:34px;letter-spacing:10px;font-weight:600;';

  const subtitle = document.createElement('p');
  subtitle.textContent = '用时 00:00';
  subtitle.style.cssText = 'margin:0;font-size:15px;letter-spacing:2px;opacity:0.82;';

  const button = document.createElement('button');
  button.textContent = '再来一局';
  button.style.cssText = [
    'margin-top:10px',
    'padding:10px 26px',
    'border:1px solid rgba(255,207,138,0.65)',
    'border-radius:999px',
    'background:rgba(255,207,138,0.12)',
    'color:#ffcf8a',
    'font:600 15px/1.4 system-ui,Segoe UI,Microsoft YaHei,sans-serif',
    'letter-spacing:4px',
    'cursor:pointer',
  ].join(';');
  button.addEventListener('click', () => location.reload());

  card.append(title, subtitle, button);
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
    showCompletion(elapsedSeconds: number): void {
      subtitle.textContent = `用时 ${formatElapsed(elapsedSeconds)}`;
      overlay.style.display = 'flex';
    },
    dispose(): void {
      progress.remove();
      overlay.remove();
    },
  };
}
