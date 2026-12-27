import { expect, test } from 'vitest';
import { createKeyRepeat } from './keyRepeat';

/** How many moves a held key makes when the TV repeats it every `interval` ms. */
function moves(interval: number, duration: number) {
  const repeat = createKeyRepeat();
  let count = 0;
  for (let time = 0; time <= duration; time += interval) if (repeat.admit('right', time)) count++;
  return count;
}

test('every separate press counts, however fast', () => {
  const repeat = createKeyRepeat();
  for (let time = 0; time < 500; time += 20) {
    expect(repeat.admit('right', time)).toBe('press');
    repeat.release('right');
  }
});

test('a held arrow moves at the same pace on every TV, and picks up', () => {
  expect(Math.abs(moves(30, 900) - moves(50, 900))).toBeLessThanOrEqual(1);
  const repeat = createKeyRepeat();
  const times: number[] = [];
  for (let time = 0; time <= 4000; time += 10) if (repeat.admit('down', time)) times.push(time);
  const gaps = times.slice(1).map((time, index) => time - times[index]);
  expect(gaps[0]).toBe(150);
  expect(gaps.at(-1)).toBe(80);
  expect([...gaps].sort((a, b) => b - a)).toEqual(gaps);
});

test('a held key is told apart from a press, and another direction is a press', () => {
  const repeat = createKeyRepeat();
  expect(repeat.admit('right', 0)).toBe('press');
  expect(repeat.admit('right', 100)).toBe(false);
  expect(repeat.admit('right', 160)).toBe('held');
  expect(repeat.admit('left', 170)).toBe('press');
});

test('after a lost keyup the next press still counts', () => {
  const repeat = createKeyRepeat();
  repeat.admit('right', 0);
  expect(repeat.admit('right', 1000)).toBe('press');
});
