import type { VfxKind } from '../types';
export function applyCanvasVfx(ctx: CanvasRenderingContext2D, kind: VfxKind, width: number, height: number, intensity = 0.5, time = 0): void {
  const amount = Math.max(0, Math.min(1, intensity));
  if (kind === 'none') return;
  ctx.save();
  if (kind === 'glow') {
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = `rgba(124,92,255,${0.05 + amount * 0.12})`; ctx.fillRect(0, 0, width, height);
    const g = ctx.createRadialGradient(width * 0.5, height * 0.45, 0, width * 0.5, height * 0.45, width * 0.75);
    g.addColorStop(0, 'rgba(34,211,238,0)'); g.addColorStop(1, `rgba(0,0,0,${amount * 0.35})`); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  } else if (kind === 'vignette') {
    const g = ctx.createRadialGradient(width / 2, height / 2, width * 0.15, width / 2, height / 2, width * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${amount * 0.8})`); ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  } else if (kind === 'glitch') {
    const phase = Math.floor(time * 8) % 3; ctx.globalAlpha = amount * 0.28;
    ctx.fillStyle = '#22d3ee'; ctx.fillRect((phase * 93) % width, height * 0.2, width * 0.45, 3 + amount * 12);
    ctx.fillStyle = '#e879f9'; ctx.fillRect(width * 0.18, height * (0.55 + phase * 0.06), width * 0.62, 2 + amount * 10);
  } else if (kind === 'grain') {
    ctx.globalAlpha = amount * 0.11; ctx.fillStyle = '#fff';
    for (let i = 0; i < 90; i++) { const x = (i * 127.1 + Math.floor(time * 30) * 17) % width; const y = (i * 311.7) % height; ctx.fillRect(x, y, 2, 2); }
  } else if (kind === 'teal-orange') {
    ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = `rgba(12,140,160,${amount * 0.25})`; ctx.fillRect(0, 0, width, height);
    const g = ctx.createLinearGradient(0, 0, width, height); g.addColorStop(0, `rgba(255,125,40,${amount * 0.12})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  } else if (kind === 'cyberpunk') {
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = `rgba(170,40,255,${amount * 0.14})`; ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}
