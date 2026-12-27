// What the browsers of webOS 5 to 23 (Chrome 68 to 94) lack. Only the build for older TVs loads this file.
function add(target: object, name: string, value: unknown) {
  if (!(name in target))
    Object.defineProperty(target, name, { value, writable: true, configurable: true });
}
add(Array.prototype, 'at', function (this: unknown[], index: number) {
  return this[index < 0 ? this.length + index : index];
});
add(Object, 'fromEntries', (entries: Iterable<[string, unknown]>) => {
  const result: Record<string, unknown> = {};
  for (const [key, value] of entries) result[key] = value;
  return result;
});
add(window, 'queueMicrotask', (work: () => void) => {
  void Promise.resolve().then(work);
});
add(Element.prototype, 'replaceChildren', function (this: Element, ...nodes: (Node | string)[]) {
  this.textContent = '';
  this.append(...nodes);
});
add(Array.prototype, 'flatMap', function <
  T,
  R,
>(this: T[], map: (item: T, index: number) => R | R[]) {
  return ([] as R[]).concat(...this.map(map));
});

/** Before Chrome 90 the `signal` of a listener is ignored without a word, and it is never removed. */
function knowsSignal() {
  let isRead = false;
  const options = {
    get signal() {
      isRead = true;
      return undefined;
    },
  };
  document.createElement('i').addEventListener('x', () => undefined, options);
  return isRead;
}
if (!knowsSignal()) {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own `this` below
  const listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const signal = typeof options === 'object' ? options.signal : undefined;
    if (signal?.aborted) return;
    listen.call(this, type, listener, options);
    if (!signal) return;
    listen.call(signal, 'abort', () => {
      this.removeEventListener(type, listener, options);
    });
  };
}
export {};
