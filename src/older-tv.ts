// What the browsers of webOS 5 to 23 (Chrome 68 to 94) lack. Only the build for older TVs loads this file.
function add(target: object, name: string, value: unknown) {
  if (!(name in target)) Object.defineProperty(target, name, { value, writable: true, configurable: true });
}
add(Array.prototype, 'at', function (this: unknown[], index: number) { return this[index < 0 ? this.length + index : index]; });
add(Object, 'fromEntries', (entries: Iterable<[string, unknown]>) => {
  const result: Record<string, unknown> = {};
  for (const [key, value] of entries) result[key] = value;
  return result;
});
add(window, 'queueMicrotask', (work: () => void) => { void Promise.resolve().then(work); });
add(Element.prototype, 'replaceChildren', function (this: Element, ...nodes: (Node | string)[]) {
  this.textContent = '';
  this.append(...nodes);
});
export {};
