import { Copy, Scissors, Trash2, Plus, ZoomIn } from 'lucide-react';
import { useRef } from 'react';
import type { Clip, SceneTransition, TrackKind } from '../types';
const tracks: Array<{ id: TrackKind; label: string; icon: string }> = [
  { id: 'video', label: 'Video / Motion', icon: '▣' }, { id: 'overlay', label: 'Overlay / PIP', icon: '▧' },
  { id: 'text', label: 'Text / Captions', icon: 'T' }, { id: 'vfx', label: 'VFX / Adjust', icon: '✧' }, { id: 'audio', label: 'Audio / SFX', icon: '♫' },
];
interface TimelineProps {
  clips: Clip[]; transitions: SceneTransition[]; duration: number; time: number; selectedId: string | null; zoom: number;
  onTime: (time: number) => void; onZoom: (zoom: number) => void; onSelect: (id: string) => void;
  onSplit: () => void; onDuplicate: () => void; onDelete: () => void;
  onTransition: (left: Clip, right: Clip) => void; onTrim: (clip: Clip, start: number, duration: number) => void;
}
export function Timeline({ clips, transitions, duration, time, selectedId, zoom, onTime, onZoom, onSelect, onSplit, onDuplicate, onDelete, onTransition, onTrim }: TimelineProps) {
  const pps = 62 * zoom; const width = Math.max(640, duration * pps + 160);
  const pinchDistance = useRef<number | null>(null);
  const videoClips = clips.filter(c => c.track === 'video').sort((a, b) => a.start - b.start);
  return (
    <section className="timeline-panel glass-panel">
      <div className="timeline-topbar">
        <div className="timeline-heading"><span className="panel-kicker">EDIT TIMELINE</span><strong>Multi-track sequence</strong><span className="timeline-meta">{clips.length} layers · {duration.toFixed(1)}s</span></div>
        <div className="timeline-actions">
          <button className="icon-button compact" title="Split selected clip at playhead" onClick={onSplit}><Scissors size={15} /></button>
          <button className="icon-button compact" title="Duplicate selected clip" onClick={onDuplicate}><Copy size={15} /></button>
          <button className="icon-button compact danger" title="Delete selected clip" onClick={onDelete}><Trash2 size={15} /></button>
          <div className="zoom-control"><ZoomIn size={14} /><input aria-label="Timeline zoom" type="range" min="0.55" max="2.6" step="0.05" value={zoom} onChange={e => onZoom(Number(e.target.value))} /></div>
        </div>
      </div>
      <div className="timeline-scroll" onTouchStart={e => { if (e.touches.length === 2) pinchDistance.current = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }} onTouchMove={e => { if (e.touches.length === 2 && pinchDistance.current) { const next = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); onZoom(Math.max(0.55, Math.min(2.6, zoom * (next / pinchDistance.current)))); pinchDistance.current = next; } }} onTouchEnd={() => { pinchDistance.current = null; }}>
        <div className="timeline-workspace" style={{ width }}>
          <div className="track-ruler"><div className="track-name ruler-label">TRACKS</div><div className="ruler-canvas" style={{ width: width - 132 }} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onTime(Math.max(0, Math.min(duration, (e.clientX - r.left) / pps))); }}>
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => <span key={i} className="ruler-tick" style={{ left: i * pps }}>{`00:${String(i).padStart(2, '0')}`}</span>)}
            <div className="playhead-line" style={{ left: time * pps }} />
          </div></div>
          {tracks.map(track => (
            <div className="track-row" key={track.id}>
              <div className="track-name"><span className="track-icon">{track.icon}</span>{track.label}</div>
              <div className={`track-canvas track-${track.id}`} style={{ width: width - 132 }} onClick={e => { const target = e.target as HTMLElement; if (target.classList.contains('track-canvas')) { const r = e.currentTarget.getBoundingClientRect(); onTime(Math.max(0, Math.min(duration, (e.clientX - r.left) / pps))); } }}>
                {clips.filter(c => c.track === track.id).map(clip => (
                  <div key={clip.id} className={`timeline-clip ${selectedId === clip.id ? 'selected' : ''} clip-${track.id}`} style={{ left: clip.start * pps, width: Math.max(26, clip.duration * pps), background: `${clip.color}55`, borderColor: `${clip.color}aa` }} onClick={() => onSelect(clip.id)}>
                    <button className="trim-handle trim-left" aria-label={`Trim start ${clip.name}`} onPointerDown={e => { e.stopPropagation(); const startX = e.clientX; const originalStart = clip.start; const originalEnd = clip.start + clip.duration; const move = (ev: PointerEvent) => { const delta = (ev.clientX - startX) / pps; const next = Math.max(0, Math.min(originalEnd - 0.25, originalStart + delta)); onTrim(clip, next, originalEnd - next); }; const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); }} />
                    <span>{clip.name}</span><small>{clip.speed.toFixed(2)}×</small>
                    <button className="trim-handle trim-right" aria-label={`Trim end ${clip.name}`} onPointerDown={e => { e.stopPropagation(); const startX = e.clientX; const originalEnd = clip.start + clip.duration; const move = (ev: PointerEvent) => { onTrim(clip, clip.start, Math.max(0.25, originalEnd + (ev.clientX - startX) / pps - clip.start)); }; const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); }} />
                  </div>
                ))}
                {track.id === 'video' && videoClips.slice(0, -1).map((clip, index) => {
                  const next = videoClips[index + 1]; const at = (clip.start + clip.duration) * pps;
                  return <button key={`${clip.id}-${next.id}`} className="transition-node" title="Change scene transition" style={{ left: at - 12 }} onClick={() => onTransition(clip, next)}><Plus size={12} /></button>;
                })}
                <div className="playhead-line" style={{ left: time * pps }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="timeline-scrub"><span className="time-readout">00:{time.toFixed(1).padStart(4, '0')}</span><input aria-label="Playhead position" type="range" min="0" max={duration} step="0.01" value={Math.min(time, duration)} onChange={e => onTime(Number(e.target.value))} /><span className="time-readout muted">00:{duration.toFixed(1).padStart(4, '0')}</span></div>
    </section>
  );
}
