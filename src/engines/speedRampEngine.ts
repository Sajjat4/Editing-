export type SpeedPreset = 'normal' | 'montage' | 'hero-moment' | 'bullet-time' | 'jump-cut' | 'flash-in-out';
export const speedPresetPoints: Record<Exclude<SpeedPreset, 'normal'>, Array<[number, number]>> = {
  montage: [[0, 2.2], [0.2, 1.4], [0.55, 2.6], [1, 1.8]],
  'hero-moment': [[0, 2.8], [0.28, 0.45], [0.72, 0.45], [1, 2.4]],
  'bullet-time': [[0, 1.8], [0.22, 0.25], [0.8, 0.25], [1, 1.5]],
  'jump-cut': [[0, 1], [0.28, 1], [0.3, 3.5], [0.62, 3.5], [0.64, 1], [1, 1]],
  'flash-in-out': [[0, 4], [0.16, 1], [0.84, 1], [1, 4]],
};
export function speedAt(preset: SpeedPreset, normalizedTime: number, baseSpeed = 1): number {
  if (preset === 'normal') return baseSpeed;
  const points = speedPresetPoints[preset]; const t = Math.max(0, Math.min(1, normalizedTime));
  const index = points.findIndex(([x]) => x >= t);
  if (index <= 0) return points[0][1];
  const [x0, y0] = points[index - 1]; const [x1, y1] = points[index];
  const local = (t - x0) / Math.max(0.0001, x1 - x0);
  return Math.max(0.25, Math.min(4, (y0 + (y1 - y0) * local) * baseSpeed));
}
