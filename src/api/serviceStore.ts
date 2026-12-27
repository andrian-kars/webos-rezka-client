// The TV service cannot write files, so the app keeps the service's data (see service/app-store.cjs).
export interface StoreReply {
  id: string;
  parts: Record<string, { revision: number; data: string }>;
}
const prefix = 'rezka.service.';
const names = ['session', 'progress', 'account'];

let serviceId = '';
let revisions: Record<string, number> = {};
// Also kept in memory, so a full or blocked localStorage only matters after the app is closed.
const saved: Record<string, string> = {};
for (const name of names) {
  try {
    const data = localStorage.getItem(prefix + name);
    if (data) saved[name] = data;
  } catch {
    /* Start signed out. */
  }
}

/** The mirror in use, known even when the site does not answer. */
export function savedMirror(): string {
  try {
    return String((JSON.parse(saved.session) as { mirror?: unknown }).mirror);
  } catch {
    return '';
  }
}

export function storeRequest(withData: boolean) {
  return { id: serviceId, revisions, ...(withData ? { saved } : {}) };
}

export function applyStore(reply: StoreReply | undefined) {
  if (!reply) return;
  if (reply.id !== serviceId) {
    serviceId = reply.id;
    revisions = {};
  }
  for (const name of names) {
    const part = reply.parts[name];
    if (!part || part.revision <= (revisions[name] ?? 0)) continue;
    revisions = { ...revisions, [name]: part.revision };
    saved[name] = part.data;
    try {
      localStorage.setItem(prefix + name, part.data);
    } catch {
      /* Kept in memory until the app is closed. */
    }
  }
}
