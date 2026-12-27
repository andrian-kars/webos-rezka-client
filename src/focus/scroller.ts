/**
 * Moves one scroll position towards a target that may change on the way. The browser's own
 * smooth scrolling starts over with every press, so a held arrow would stutter; here the speed
 * carries on, and the last target always wins.
 */
type Axis = 'scrollTop' | 'scrollLeft';
type Glide = { target: number; position: number; frame: number; time: number };

/** About how long it takes to cover two thirds of what is left, in milliseconds. */
const SETTLE = 75;
const glides: Record<Axis, Map<Element, Glide>> = { scrollTop: new Map(), scrollLeft: new Map() };

const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where a scroll position is going, or where it is when it rests. */
export const scrollTarget = (element: Element, axis: Axis) =>
  glides[axis].get(element)?.target ?? element[axis];

export function stopScroll(element: Element, axis?: Axis) {
  for (const key of axis ? [axis] : (['scrollTop', 'scrollLeft'] as const)) {
    const glide = glides[key].get(element);
    if (glide) cancelAnimationFrame(glide.frame);
    glides[key].delete(element);
  }
}

export function scrollTo(element: Element, axis: Axis, target: number) {
  const size =
    axis === 'scrollTop'
      ? element.scrollHeight - element.clientHeight
      : element.scrollWidth - element.clientWidth;
  const goal = Math.round(Math.min(Math.max(0, target), Math.max(0, size)));
  const running = glides[axis].get(element);
  if (running) {
    running.target = goal;
    return;
  }
  if (Math.abs(element[axis] - goal) < 1) return;
  if (prefersReducedMotion() || document.hidden) {
    element[axis] = goal;
    return;
  }
  const glide: Glide = { target: goal, position: element[axis], frame: 0, time: 0 };
  const step = (time: number) => {
    // A frame that comes late, as on a busy TV, covers more of the way instead of falling behind.
    const elapsed = glide.time ? Math.min(100, time - glide.time) : 16;
    glide.time = time;
    glide.position += (glide.target - glide.position) * (1 - Math.exp(-elapsed / SETTLE));
    const arrived = Math.abs(glide.target - glide.position) < 1;
    element[axis] = arrived ? glide.target : glide.position;
    if (arrived || !element.isConnected) glides[axis].delete(element);
    else glide.frame = requestAnimationFrame(step);
  };
  glides[axis].set(element, glide);
  glide.frame = requestAnimationFrame(step);
}
