import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { VideoProject } from '../types';
import { renderProjectFrame, type MediaCache } from '../engines/renderEngine';

export interface CanvasPreviewHandle {
  renderAt: (time: number) => void;
  getCanvas: () => HTMLCanvasElement | null;
}
interface CanvasPreviewProps { project: VideoProject; time: number; playing: boolean; selectedId?: string | null; onMoveSelected?: (x: number, y: number) => void; onScaleSelected?: (scale: number) => void; }

export const CanvasPreview = forwardRef<CanvasPreviewHandle, CanvasPreviewProps>(function CanvasPreview({ project, time, playing, selectedId, onMoveSelected, onScaleSelected }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaRef = useRef<MediaCache>(new Map());
  const projectRef = useRef(project);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; originX: number; originY: number; rect: DOMRect } | null>(null);
  const pinchRef = useRef<{ distance: number; scale: number } | null>(null);
  projectRef.current = project;

  useImperativeHandle(ref, () => ({
    renderAt: (at) => { const canvas = canvasRef.current; if (canvas) renderProjectFrame(canvas, { ...projectRef.current, width: canvas.width, height: canvas.height }, mediaRef.current, at); },
    getCanvas: () => canvasRef.current,
  }), []);

  useEffect(() => {
    const old = mediaRef.current;
    const next: MediaCache = new Map();
    for (const clip of project.clips) {
      if (!clip.assetUrl || (clip.kind !== 'image' && clip.kind !== 'video')) continue;
      const existing = old.get(clip.id);
      if (existing && (existing as HTMLMediaElement | HTMLImageElement).src === clip.assetUrl) { next.set(clip.id, existing); continue; }
      if (clip.kind === 'video') {
        const video = document.createElement('video'); video.src = clip.assetUrl; video.muted = true; video.playsInline = true; video.preload = 'auto';
        video.addEventListener('loadedmetadata', () => { const canvas = canvasRef.current; if (canvas) renderProjectFrame(canvas, projectRef.current, next, time); }, { once: true });
        next.set(clip.id, video);
      } else {
        const image = new Image(); image.decoding = 'async'; image.src = clip.assetUrl;
        image.onload = () => { const canvas = canvasRef.current; if (canvas) renderProjectFrame(canvas, projectRef.current, next, time); };
        next.set(clip.id, image);
      }
    }
    for (const [id, element] of old) if (!next.has(id) && element instanceof HTMLVideoElement) { element.pause(); element.removeAttribute('src'); element.load(); }
    mediaRef.current = next;
    const canvas = canvasRef.current;
    if (canvas) { canvas.width = project.width; canvas.height = project.height; renderProjectFrame(canvas, project, next, time); }
  }, [project.clips, project.width, project.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) renderProjectFrame(canvas, project, mediaRef.current, time);
  }, [project, time]);

  return (
    <div className="preview-frame" style={{ aspectRatio: `${project.width} / ${project.height}` }} data-playing={playing}
      onPointerDown={e => { const clip = project.clips.find(c => c.id === selectedId); if (!clip || !(e.target instanceof HTMLCanvasElement)) return; dragRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, originX: clip.x, originY: clip.y, rect: e.currentTarget.getBoundingClientRect() }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => { const drag = dragRef.current; if (!drag || drag.pointerId !== e.pointerId) return; onMoveSelected?.(drag.originX + (e.clientX - drag.x) / Math.max(1, drag.rect.width), drag.originY + (e.clientY - drag.y) / Math.max(1, drag.rect.height)); }}
      onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}
      onTouchStart={e => { const clip = project.clips.find(c => c.id === selectedId); if (clip && e.touches.length === 2) pinchRef.current = { distance: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), scale: clip.scale }; }}
      onTouchMove={e => { const clip = project.clips.find(c => c.id === selectedId); if (clip && e.touches.length === 2 && pinchRef.current) { e.preventDefault(); const distance = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); onScaleSelected?.(Math.max(0.2, Math.min(2.5, pinchRef.current.scale * distance / Math.max(1, pinchRef.current.distance)))); } }}
      onTouchEnd={() => { pinchRef.current = null; }}>
      <div className="preview-corner preview-corner-tl" /><div className="preview-corner preview-corner-br" />
      <canvas ref={canvasRef} className="preview-canvas" aria-label="Live video preview" />
      <div className="preview-safe-area" />
      <div className="preview-frame-label"><span className="live-dot" /> LIVE PREVIEW <span>{project.width} × {project.height}</span></div>
    </div>
  );
});
