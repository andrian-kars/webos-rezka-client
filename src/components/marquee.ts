const DELAY_MS = 900;
const PIXELS_PER_SECOND = 45;

/**
 * A title too long for its card scrolls by itself while the card has the focus. Returns a function
 * that puts it back.
 */
export function startMarquee(title: HTMLElement): () => void {
  let animation: Animation | undefined;
  const timer = setTimeout(() => {
    const text = title.firstElementChild as HTMLElement | null;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!text || title.scrollWidth <= title.clientWidth + 1) return;
    title.classList.add('marquee');
    const distance = text.offsetWidth - title.clientWidth;
    if (distance <= 0) {
      title.classList.remove('marquee');
      return;
    }
    const end = `translateX(${-distance}px)`;
    const frames = [
      { transform: 'translateX(0)' },
      { transform: 'translateX(0)', offset: 0.2 },
      { transform: end, offset: 0.8 },
      { transform: end },
    ];
    animation = text.animate(frames, {
      duration: ((distance / PIXELS_PER_SECOND) * 1000) / 0.6,
      iterations: Infinity,
      direction: 'alternate',
      easing: 'linear',
    });
  }, DELAY_MS);
  return () => {
    clearTimeout(timer);
    animation?.cancel();
    title.classList.remove('marquee');
  };
}
