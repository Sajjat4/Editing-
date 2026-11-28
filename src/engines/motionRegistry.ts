export interface MotionPreset {
  id: string; name: string; family: string; description: string; duration: number;
  colors: string[]; template: 'title' | 'stat' | 'hud' | 'caption' | 'particle' | 'scene';
}

export const motionPresets: MotionPreset[] = [
  { id: 'word-slam-hook', name: 'Word Slam Hook', family: 'Kinetic type', description: 'Bold two-line hook with a punchy entrance.', duration: 2.4, colors: ['#8b5cf6', '#f8fafc'], template: 'title' },
  { id: 'blur-in-title', name: 'Blur In Title', family: 'Titles', description: 'Premium soft-focus title reveal.', duration: 3, colors: ['#06b6d4', '#ffffff'], template: 'title' },
  { id: 'number-counter', name: 'Number Counter', family: 'Data', description: 'Animated metric and supporting label.', duration: 3, colors: ['#22d3ee', '#a78bfa'], template: 'stat' },
  { id: 'callout-labels', name: 'HUD Callout', family: 'HUD', description: 'Technical annotation panel with leader line.', duration: 3.5, colors: ['#22d3ee', '#0f172a'], template: 'hud' },
  { id: 'lower-third', name: 'Glass Lower Third', family: 'Titles', description: 'Glass caption bar with accent line.', duration: 4, colors: ['#7c3aed', '#ffffff'], template: 'caption' },
  { id: 'confetti-burst', name: 'Confetti Burst', family: 'Effects', description: 'A celebratory particle overlay.', duration: 2, colors: ['#22d3ee', '#a78bfa'], template: 'particle' },
  { id: 'hero-aurora-night', name: 'Hero Aurora', family: 'Backdrops', description: 'Ambient neon gradient scene.', duration: 5, colors: ['#4338ca', '#0e7490'], template: 'scene' },
];

export function findMotion(id: string): MotionPreset | undefined { return motionPresets.find(m => m.id === id); }

/** Optional upstream integration. Build opus-motion-library's web entry in a sibling workspace, then expose it through an import map/server package. */
export async function loadOpusMotionRuntime(): Promise<unknown | null> {
  try {
    const packageName = 'opus-motion-library/web';
    return await import(/* @vite-ignore */ packageName);
  } catch { return null; }
}
