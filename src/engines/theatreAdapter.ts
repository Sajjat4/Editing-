export async function createTheatreTimeline(projectName: string) {
  const theatre = await import('@theatre/core');
  const project = theatre.getProject(projectName);
  const sheet = project.sheet('FrameForge Timeline');
  const object = sheet.object('Layer Transform', { x: 0, y: 0, scale: 1, opacity: 1 }, { x: { nudgeMultiplier: 1 }, y: { nudgeMultiplier: 1 }, scale: { range: [0, 4] }, opacity: { range: [0, 1] } });
  return { project, sheet, object };
}
