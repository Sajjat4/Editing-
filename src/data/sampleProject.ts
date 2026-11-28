import type { Clip, VideoProject } from '../types';

const makeClip = (clip: Partial<Clip> & Pick<Clip, 'id' | 'name' | 'track' | 'kind' | 'start' | 'duration'>): Clip => ({
  color: '#6d5dfc', speed: 1, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0,
  vfx: 'none', vfxIntensity: 0.5, keyframes: [], ...clip,
});

export const starterProject: VideoProject = {
  id: 'project-frameforge-starter',
  name: 'Neon Launch — New Project',
  aspect: '9:16', width: 1080, height: 1920, fps: 30, duration: 12,
  clips: [
    makeClip({ id: 'c1', name: 'Opening atmosphere', track: 'video', kind: 'motion', start: 0, duration: 5, color: '#15102f', text: 'FRAMEFORGE' }),
    makeClip({ id: 'c2', name: 'Hero title', track: 'text', kind: 'text', start: 0.5, duration: 4.2, color: '#7c5cff', text: 'CREATE\nWITHOUT LIMITS', x: 0, y: 0.1, scale: 1 }),
    makeClip({ id: 'c3', name: 'Reveal scene', track: 'video', kind: 'motion', start: 5, duration: 4, color: '#0b2433', text: 'MAKE IT MOVE' }),
    makeClip({ id: 'c4', name: 'Subtitle', track: 'text', kind: 'text', start: 5.5, duration: 3.2, color: '#14d9df', text: 'Your ideas, in motion.', y: 0.24, scale: 0.45 }),
    makeClip({ id: 'c5', name: 'Final card', track: 'video', kind: 'motion', start: 9, duration: 3, color: '#1c1030', text: 'FRAMEFORGE' }),
    makeClip({ id: 'c6', name: 'Glow adjustment', track: 'vfx', kind: 'effect', start: 0, duration: 12, color: '#a855f7', vfx: 'glow', vfxIntensity: 0.45 }),
  ],
  transitions: [
    { id: 't1', leftClipId: 'c1', rightClipId: 'c3', type: 'zoom', duration: 0.6 },
    { id: 't2', leftClipId: 'c3', rightClipId: 'c5', type: 'glitch', duration: 0.45 },
  ],
  references: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
};
