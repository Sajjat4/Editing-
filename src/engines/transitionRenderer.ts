import type { TransitionKind } from '../types';

export function drawTransitionMask(ctx: CanvasRenderingContext2D, type: TransitionKind, progress: number, width: number, height: number): void {
  const p = Math.max(0, Math.min(1, progress));
  ctx.save();
  switch (type) {
    case 'directional-wipe':
      ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, width * (1 - p), height); break;
    case 'cross-dissolve':
      // The incoming scene is already alpha-composited by renderEngine.
      break;
    case 'zoom':
      ctx.fillStyle = `rgba(5,7,13,${Math.max(0, 0.8 - p * 1.3)})`; ctx.fillRect(0, 0, width, height); break;
    case 'spin':
      ctx.translate(width / 2, height / 2); ctx.rotate((1 - p) * Math.PI * 0.5); ctx.fillStyle = '#05070d'; ctx.globalAlpha = 1 - p; ctx.fillRect(-width, -height, width * 2, height * 2); break;
    case 'glitch':
      ctx.fillStyle = `rgba(34,211,238,${(1 - p) * 0.45})`; ctx.fillRect((p * 71) % width, 0, width * 0.17, height);
      ctx.fillStyle = `rgba(217,70,239,${(1 - p) * 0.35})`; ctx.fillRect(width * (1 - p) * 0.3, 0, width * 0.08, height); break;
    case 'flash':
      ctx.fillStyle = `rgba(255,255,255,${Math.sin(p * Math.PI) * 0.7})`; ctx.fillRect(0, 0, width, height); break;
    case 'light-leak':
      const g = ctx.createRadialGradient(width * p, height * 0.4, 0, width * p, height * 0.4, width * 0.9);
      g.addColorStop(0, `rgba(251,146,60,${(1 - p) * 0.65})`); g.addColorStop(1, 'rgba(251,146,60,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, width, height); break;
    case 'whip-pan':
      ctx.fillStyle = `rgba(5,7,13,${Math.max(0, 0.8 - p)})`; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = `rgba(255,255,255,${(1 - p) * 0.13})`; ctx.fillRect(0, height * 0.38, width, height * 0.24); break;
  }
  ctx.restore();
}
