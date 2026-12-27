import type { Direction } from './groups';

/**
 * The pace of a held arrow. The first press always counts. Then the focus moves at an even
 * pace that picks up, however often this TV repeats the key.
 */
const PACE = [
  { after: 0, every: 150 },
  { after: 900, every: 105 },
  { after: 2200, every: 75 },
];
/** Without a repeat for this long the key was let go, even if its keyup got lost. */
const RELEASED = 700;

export function createKeyRepeat() {
  let held: Direction | undefined;
  let startedAt = 0;
  let seenAt = 0;
  let movedAt = 0;

  return {
    /** Whether this keydown moves the focus, and whether it is a press of its own or a held key. */
    admit(direction: Direction, now = performance.now()): 'press' | 'held' | false {
      if (direction !== held || now - seenAt > RELEASED) {
        held = direction;
        startedAt = seenAt = movedAt = now;
        return 'press';
      }
      seenAt = now;
      let every = PACE[0].every;
      for (const pace of PACE) if (now - startedAt >= pace.after) every = pace.every;
      if (now - movedAt < every) return false;
      movedAt = now;
      return 'held';
    },
    release(direction?: Direction) {
      if (!direction || direction === held) held = undefined;
    },
  };
}
