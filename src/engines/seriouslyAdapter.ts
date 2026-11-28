export async function loadSeriouslyRuntime(): Promise<unknown | null> {
  try { const packageName = 'seriously.js'; return await import(/* @vite-ignore */ packageName); } catch { return null; }
}
