export async function createFabricWorkspace(element: HTMLCanvasElement): Promise<unknown> {
  const fabricModule = await import('fabric');
  return new fabricModule.Canvas(element, { preserveObjectStacking: true, selection: true, backgroundColor: 'rgba(9,13,24,0)' });
}
