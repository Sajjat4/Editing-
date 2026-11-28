export async function mountLottie(container: HTMLElement, animationData: object, loop = true): Promise<{ destroy: () => void }> {
  const module = await import('lottie-web');
  const animation = module.default.loadAnimation({ container, renderer: 'svg', loop, autoplay: true, animationData });
  return { destroy: () => animation.destroy() };
}
