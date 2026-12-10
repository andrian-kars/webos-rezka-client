'use strict';
const crypto = require('node:crypto');
const MAX_PART = 1024 * 1024;

// The TV gives a JS service no folder it may write to and stops the service when it is idle, so the app
// keeps the service's data. A freshly started service asks for that data once; after that, each reply
// carries the parts the app has not seen yet.
function createAppStore(names) {
  const id = crypto.randomBytes(8).toString('hex');
  const parts = new Map();
  let restored = false;
  const store = {
    get: name => parts.get(name)?.data,
    set(name, data) { parts.set(name, { revision: (parts.get(name)?.revision || 0) + 1, data }); },
    wrap(dispatch, onRestore) {
      return async request => {
        const seen = request && request.store && typeof request.store === 'object' ? request.store : {};
        if (!restored) {
          const saved = seen.saved;
          if (!saved || typeof saved !== 'object') return { returnValue: false, errorCode: 'STORE_REQUIRED', errorText: 'Could not complete the action. Please try again.', retryable: true };
          restored = true;
          for (const name of names) if (typeof saved[name] === 'string' && saved[name].length <= MAX_PART) parts.set(name, { revision: 0, data: saved[name] });
          onRestore();
        }
        const reply = await dispatch(request);
        const changed = {};
        for (const [name, part] of parts) {
          const known = seen.id === id && seen.revisions ? seen.revisions[name] : undefined;
          if (part.revision > 0 && part.revision !== known) changed[name] = part;
        }
        return Object.keys(changed).length ? { ...reply, store: { id, parts: changed } } : reply;
      };
    },
  };
  return store;
}

module.exports = { createAppStore };
