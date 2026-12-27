import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { installRemote, type RemoteOptions } from './remote';

/* jsdom has no layout, so each item says where it stands: data-at="left top width height". */
beforeEach(() => {
  const box = (element: Element): DOMRect => {
    const own = element.getAttribute('data-at');
    if (own) {
      const [left, top, width, height] = own.split(' ').map(Number);
      return new DOMRect(left, top, width, height);
    }
    const boxes = [...element.querySelectorAll('[data-at]')].map(box);
    if (!boxes.length) return new DOMRect();
    const left = Math.min(...boxes.map((item) => item.left));
    const top = Math.min(...boxes.map((item) => item.top));
    const right = Math.max(...boxes.map((item) => item.right));
    const bottom = Math.max(...boxes.map((item) => item.bottom));
    return new DOMRect(left, top, right - left, bottom - top);
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return box(this);
  });
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return (this.isConnected ? [box(this)] : []) as unknown as DOMRectList;
  });
});

let stop: () => void = () => undefined;
afterEach(() => {
  stop();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function open(html: string, options: Partial<RemoteOptions> = {}) {
  document.body.innerHTML = html;
  stop = installRemote({
    onBack: () => undefined,
    onEdge: () => undefined,
    onLost: () => undefined,
    ...options,
  });
}
const button = (id: string, at: string, rest = '') =>
  `<button id="${id}" data-at="${at}" ${rest}></button>`;
const focus = (id: string) => document.getElementById(id)?.focus();
const focused = () => document.activeElement?.id;
function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement?.dispatchEvent(event);
  document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
  return event;
}
const row = (name: string, top: number, count: number, rest = '') =>
  `<div data-focus="row">${Array.from({ length: count }, (_, index) =>
    button(`${name}${index}`, `${index * 100} ${top} 90 90`, rest),
  ).join('')}</div>`;

describe('moving', () => {
  test('a list is entered by its first item from above and its last from below, wherever they stand', () => {
    // The menu while it slides open: the button beside Profile is closer to the middle of Settings.
    open(`<div data-focus="list">${button('settings', '23 850 140 60')}
      <div data-focus="list">${button('profile', '23 970 26 70')}${button('retry', '63 990 120 40')}</div>
      ${button('below', '23 1060 140 60')}</div>`);
    focus('settings');
    press('ArrowDown');
    expect(focused()).toBe('profile');
    press('ArrowDown');
    expect(focused()).toBe('retry');
    press('ArrowDown');
    expect(focused()).toBe('below');
    press('ArrowUp');
    expect(focused()).toBe('retry');
  });

  test('Up and Down go from row to row, straight and back to the same item', () => {
    open(row('a', 0, 6) + row('b', 100, 6) + row('c', 200, 2));
    focus('a4');
    press('ArrowDown');
    expect(focused()).toBe('b4');
    press('ArrowRight');
    press('ArrowDown');
    expect(focused()).toBe('c1');
    press('ArrowUp');
    expect(focused()).toBe('b5');
    press('ArrowUp');
    expect(focused()).toBe('a4');
  });

  test('a row without anything to focus is passed over', () => {
    open(row('a', 0, 2) + row('b', 100, 2, 'disabled') + row('c', 200, 2));
    focus('a0');
    press('ArrowDown');
    expect(focused()).toBe('c0');
  });

  test('a grid keeps the column, and its short last line can be reached', () => {
    const items = Array.from({ length: 8 }, (_, index) =>
      button(`g${index}`, `${(index % 3) * 100} ${Math.floor(index / 3) * 100} 90 90`),
    );
    open(
      `<div data-focus="grid" style="display:grid;grid-template-columns:90px 90px 90px">${items.join('')}</div>`,
    );
    focus('g2');
    press('ArrowRight');
    expect(focused()).toBe('g2');
    press('ArrowDown');
    expect(focused()).toBe('g5');
    press('ArrowDown');
    expect(focused()).toBe('g7');
    press('ArrowUp');
    expect(focused()).toBe('g4');
  });

  test('a group with a marked item is entered there', () => {
    open(
      `<div data-focus="row">${button('field', '0 0 300 40')}${button('find', '310 0 50 40', 'data-focus-default')}</div>` +
        row('a', 100, 2),
    );
    focus('a0');
    press('ArrowUp');
    expect(focused()).toBe('find');
  });

  test('sideways never jumps to another line', () => {
    open(button('left', '0 0 90 40') + button('below', '200 300 90 40'));
    focus('left');
    press('ArrowRight');
    expect(focused()).toBe('left');
  });
});

describe('at the edge', () => {
  test('a press leaves the row, and a held arrow stops at its end', () => {
    const onEdge = vi.fn(() => undefined);
    open(row('a', 0, 3), { onEdge });
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    focus('a2');
    for (; now < 2000; now += 40) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true });
      document.activeElement?.dispatchEvent(event);
    }
    expect(focused()).toBe('a0');
    expect(onEdge).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
    press('ArrowLeft');
    expect(onEdge).toHaveBeenCalledOnce();
  });

  test('a window has the remote to itself', () => {
    const onEdge = vi.fn(() => undefined);
    open(
      row('a', 0, 2) +
        `<div data-focus-scope data-focus="list">${button('yes', '0 100 90 40')}${button('no', '0 150 90 40')}</div>`,
      { onEdge },
    );
    focus('yes');
    press('ArrowUp');
    expect(focused()).toBe('yes');
    press('ArrowDown');
    expect(focused()).toBe('no');
    focus('a0');
    press('ArrowDown');
    expect(focused()).toBe('yes');
    expect(onEdge).not.toHaveBeenCalled();
  });
});

describe('keys', () => {
  test('Back runs once however long it is held, and deletes text in a field', () => {
    const onBack = vi.fn();
    open('<input id="field" value="abc" data-at="0 0 100 40">', { onBack });
    const down = () =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { keyCode: 461, bubbles: true, cancelable: true }),
      );
    down();
    down();
    expect(onBack).toHaveBeenCalledOnce();
    document.dispatchEvent(new KeyboardEvent('keyup', { keyCode: 461 }));
    focus('field');
    expect(press('Backspace').defaultPrevented).toBe(false);
    expect(onBack).toHaveBeenCalledOnce();
  });

  test('a held OK does not press the button that comes up under it', () => {
    open(row('a', 0, 1));
    focus('a0');
    expect(press('Enter').defaultPrevented).toBe(false);
    expect(press('Enter', { repeat: true }).defaultPrevented).toBe(true);
  });

  test('Left and Right move through text, and lead out of an empty field', () => {
    open(
      `<div data-focus="row"><input id="field" value="abc" data-at="0 0 100 40">${button('find', '110 0 50 40')}</div>`,
    );
    const field = document.getElementById('field') as HTMLInputElement;
    field.focus();
    field.setSelectionRange(1, 1);
    press('ArrowRight');
    expect(focused()).toBe('field');
    field.value = '';
    press('ArrowRight');
    expect(focused()).toBe('find');
  });
});

describe('the pointer', () => {
  const point = (id: string, x: number) =>
    document
      .getElementById(id)
      ?.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: 5, bubbles: true }));

  test('takes the focus along, so only one thing is highlighted', () => {
    open(row('a', 0, 3) + '<input id="field" data-at="0 100 100 40">');
    focus('a0');
    point('a2', 210);
    expect(focused()).toBe('a2');
    // The page moved under a pointer that rests.
    point('a1', 210);
    expect(focused()).toBe('a2');
    // In a field the focus would open the TV's keyboard.
    point('field', 220);
    expect(focused()).toBe('a2');
  });
});
