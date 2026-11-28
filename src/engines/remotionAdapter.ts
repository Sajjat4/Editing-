export interface RemotionCompositionSpec { id: string; width: number; height: number; fps: number; durationInFrames: number; }
export function toRemotionSpec(project: { id: string; width: number; height: number; fps: number; duration: number }): RemotionCompositionSpec {
  return { id: project.id, width: project.width, height: project.height, fps: project.fps, durationInFrames: Math.ceil(project.duration * project.fps) };
}
/** Remotion rendering is intentionally an optional build/server workflow; browser canvas preview stays small and fast on phones. */
export async function loadRemotionRuntime(): Promise<unknown | null> {
  try { return await import('@remotion/player'); } catch { return null; }
}
