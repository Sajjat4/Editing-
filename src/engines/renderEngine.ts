import type { Clip, SceneTransition, VideoProject } from '../types';
import { drawTransitionMask } from './transitionRenderer';
import { applyCanvasVfx } from './vfxPipeline';
import { speedAt, type SpeedPreset } from './speedRampEngine';

export type MediaCache = Map<string, HTMLImageElement | HTMLVideoElement>;

function animatedValue(clip: Clip, property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'intensity', time: number, fallback: number): number {
  const points = clip.keyframes.filter(k => k.property === property).sort((a, b) => a.time - b.time);
  if (!points.length) return fallback;
  if (time <= points[0].time) return points[0].value;
  if (time >= points[points.length - 1].time) return points[points.length - 1].value;
  const index = points.findIndex(point => point.time >= time);
  const a = points[index - 1]; const b = points[index];
  const progress = (time - a.time) / Math.max(0.0001, b.time - a.time);
  return a.value + (b.value - a.value) * progress;
}

function clipAtTime(clip: Clip, time: number): Clip {
  const local = Math.max(0, time - clip.start);
  const presetNames: SpeedPreset[] = ['normal', 'montage', 'hero-moment', 'bullet-time', 'jump-cut', 'flash-in-out'];
  const preset = presetNames.includes(clip.speedPreset as SpeedPreset) ? clip.speedPreset as SpeedPreset : 'normal';
  const rampSpeed = speedAt(preset, local / Math.max(0.001, clip.duration), clip.speed);
  return {
    ...clip,
    x: animatedValue(clip, 'x', local, clip.x),
    y: animatedValue(clip, 'y', local, clip.y),
    scale: animatedValue(clip, 'scale', local, clip.scale),
    rotation: animatedValue(clip, 'rotation', local, clip.rotation),
    opacity: animatedValue(clip, 'opacity', local, clip.opacity),
    vfxIntensity: animatedValue(clip, 'intensity', local, clip.vfxIntensity),
    speed: rampSpeed,
  };
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
}

function drawMotionBackground(ctx: CanvasRenderingContext2D, clip: Clip, width: number, height: number, time: number): void {
  const hue = Math.floor((time * 16 + clip.start * 25) % 360);
  const g = ctx.createLinearGradient(0, 0, width, height);
  g.addColorStop(0, clip.color || `hsl(${hue} 65% 18%)`); g.addColorStop(0.55, '#0b1020'); g.addColorStop(1, `hsl(${(hue + 75) % 360} 65% 16%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 6; i++) {
    const x = width * (0.12 + i * 0.17) + Math.sin(time * 0.6 + i) * width * 0.045;
    const y = height * (0.2 + (i % 3) * 0.28) + Math.cos(time * 0.8 + i) * height * 0.06;
    const r = width * (0.08 + (i % 2) * 0.04); const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `${clip.color || '#7657ff'}66`); glow.addColorStop(1, 'rgba(15,18,30,0)');
    ctx.fillStyle = glow; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  if (clip.text) drawCenteredText(ctx, clip.text, width, height, Math.min(width * 0.105, 112), 0.5 + clip.y, '#ffffff', clip.scale, clip.opacity, clip.x, clip.rotation);
}

function drawCenteredText(ctx: CanvasRenderingContext2D, value: string, width: number, height: number, fontSize: number, yRatio: number, color: string, scale: number, opacity = 1, xOffset = 0, rotation = 0): void {
  const lines = value.split('\n'); const lineHeight = fontSize * 1.12; const totalH = lineHeight * lines.length;
  ctx.save(); ctx.globalAlpha = opacity; ctx.translate(width / 2 + xOffset * width, height * yRatio); ctx.rotate(rotation * Math.PI / 180); ctx.scale(scale, scale);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.font = `900 ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`;
  ctx.shadowColor = 'rgba(115,92,255,.35)'; ctx.shadowBlur = fontSize * 0.22;
  lines.forEach((line, i) => ctx.fillText(line, 0, i * lineHeight - totalH / 2 + lineHeight / 2, width * 0.84));
  ctx.restore();
}

function drawMedia(ctx: CanvasRenderingContext2D, clip: Clip, media: MediaCache, width: number, height: number, time: number): void {
  const element = media.get(clip.id);
  if (!element) return;
  const localTime = Math.max(0, time - clip.start);
  if (element instanceof HTMLVideoElement) {
    if (element.readyState >= 2 && Number.isFinite(element.duration)) {
      const mediaTime = clip.freezeAt !== undefined ? clip.freezeAt : clip.reverse ? Math.max(0, element.duration - localTime * clip.speed) : Math.min(element.duration, localTime * clip.speed);
      if (Math.abs(element.currentTime - mediaTime) > 0.18 && !element.seeking) { try { element.currentTime = mediaTime; } catch { /* metadata may not be ready yet */ } }
      if (element.videoWidth > 0) {
        const scale = Math.max(width / element.videoWidth, height / element.videoHeight);
        const w = element.videoWidth * scale * clip.scale; const h = element.videoHeight * scale * clip.scale;
        ctx.save(); ctx.globalAlpha = clip.opacity; ctx.translate(width / 2 + clip.x * width, height / 2 + clip.y * height); ctx.rotate(clip.rotation * Math.PI / 180);
        ctx.drawImage(element, -w / 2, -h / 2, w, h); ctx.restore();
      }
    }
  } else if (element.complete && element.naturalWidth > 0) {
    const scale = Math.max(width / element.naturalWidth, height / element.naturalHeight);
    const w = element.naturalWidth * scale * clip.scale; const h = element.naturalHeight * scale * clip.scale;
    ctx.save(); ctx.globalAlpha = clip.opacity; ctx.translate(width / 2 + clip.x * width, height / 2 + clip.y * height); ctx.rotate(clip.rotation * Math.PI / 180);
    ctx.drawImage(element, -w / 2, -h / 2, w, h); ctx.restore();
  }
}

function drawScene(ctx: CanvasRenderingContext2D, scene: Clip | undefined, project: VideoProject, media: MediaCache, time: number): void {
  const { width, height } = project;
  if (!scene) {
    const g = ctx.createLinearGradient(0, 0, width, height); g.addColorStop(0, '#0a1020'); g.addColorStop(1, '#15102b'); ctx.fillStyle = g; ctx.fillRect(0, 0, width, height); return;
  }
  const animatedScene = clipAtTime(scene, time);
  if (animatedScene.kind === 'motion' || animatedScene.kind === 'text') drawMotionBackground(ctx, animatedScene, width, height, time);
  else if (animatedScene.kind === 'image' || animatedScene.kind === 'video') drawMedia(ctx, animatedScene, media, width, height, time);
  else { ctx.fillStyle = animatedScene.color; ctx.fillRect(0, 0, width, height); }
}

function transitionFor(project: VideoProject, left: Clip, right: Clip): SceneTransition | undefined {
  return project.transitions.find(t => t.leftClipId === left.id && t.rightClipId === right.id);
}

export function renderProjectFrame(canvas: HTMLCanvasElement, project: VideoProject, media: MediaCache, time: number): void {
  const ctx = canvas.getContext('2d', { alpha: false }); if (!ctx) return;
  const { width, height } = project; ctx.clearRect(0, 0, width, height);
  const sceneClips = project.clips.filter(c => c.track === 'video' && time >= c.start && time < c.start + c.duration).sort((a, b) => a.start - b.start);
  const current = sceneClips.at(-1);
  const allScenes = project.clips.filter(c => c.track === 'video').sort((a, b) => a.start - b.start);
  let appliedTransition = false;
  for (let i = 0; i < allScenes.length - 1; i++) {
    const left = allScenes[i]; const right = allScenes[i + 1]; const transition = transitionFor(project, left, right);
    if (!transition) continue;
    const center = left.start + left.duration; const start = center - transition.duration / 2; const end = center + transition.duration / 2;
    if (time >= start && time <= end) {
      drawScene(ctx, left, project, media, time);
      const progress = (time - start) / Math.max(0.001, transition.duration);
      ctx.save(); ctx.globalAlpha = progress; drawScene(ctx, right, project, media, time); ctx.restore();
      drawTransitionMask(ctx, transition.type, progress, width, height); appliedTransition = true; break;
    }
  }
  if (!appliedTransition) drawScene(ctx, current, project, media, time);

  const active = project.clips.filter(c => c.track !== 'video' && c.track !== 'audio' && time >= c.start && time < c.start + c.duration).sort((a, b) => a.track.localeCompare(b.track));
  for (const rawClip of active) {
    const clip = clipAtTime(rawClip, time);
    if (clip.track === 'vfx') { applyCanvasVfx(ctx, clip.vfx, width, height, clip.vfxIntensity, time); continue; }
    if (clip.kind === 'image' || clip.kind === 'video') { drawMedia(ctx, clip, media, width, height, time); if (clip.vfx !== 'none') applyCanvasVfx(ctx, clip.vfx, width, height, clip.vfxIntensity, time); continue; }
    if (clip.kind === 'text' || clip.kind === 'motion') {
      const progress = Math.min(1, Math.max(0, (time - clip.start) / Math.min(0.8, clip.duration * 0.35)));
      const fadeOut = Math.min(1, Math.max(0, (clip.start + clip.duration - time) / 0.28));
      const opacity = Math.min(1, progress * fadeOut) * clip.opacity;
      drawCenteredText(ctx, clip.text || clip.name, width, height, Math.min(width * 0.078 * clip.scale, 78), 0.5 + clip.y, clip.color === '#ffffff' ? '#ffffff' : '#f8fafc', 0.92 + progress * 0.08, opacity, clip.x, clip.rotation);
      if (clip.vfx !== 'none') applyCanvasVfx(ctx, clip.vfx, width, height, clip.vfxIntensity, time);
    }
  }
}
