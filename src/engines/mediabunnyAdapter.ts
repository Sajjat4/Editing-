export async function loadMediabunny(): Promise<unknown | null> {
  try { return await import('mediabunny'); } catch { return null; }
}
