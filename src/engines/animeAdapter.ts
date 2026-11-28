export async function animateText(targets: Element | Element[], duration = 700): Promise<void> {
  const anime = await import('animejs');
  anime.animate(targets, { opacity: [0, 1], translateY: [24, 0], filter: ['blur(10px)', 'blur(0px)'], delay: anime.stagger(65), duration, ease: 'outExpo' });
}
