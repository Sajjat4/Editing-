export interface MotionCanvasHandoff { projectName: string; sceneDescription: string; aspect: '9:16' | '16:9' | '1:1'; fps: number; }
/** Motion Canvas runs through its own project/editor pipeline; this serializable handoff is the bridge from the AI Director. */
export function createMotionCanvasHandoff(sceneDescription: string, aspect: MotionCanvasHandoff['aspect'], fps: number): MotionCanvasHandoff {
  return { projectName: 'FrameForge Scene', sceneDescription, aspect, fps };
}
