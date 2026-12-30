// Keeps moments, pictures and recordings in the visitor's own browser.
let db;
const open = () => (db ??= new Promise((done, fail) => {
  const r = indexedDB.open('moment-world', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('moments', { keyPath: 'id' }); r.result.createObjectStore('drafts', { keyPath: 'id' }); r.result.createObjectStore('me'); };
  r.onsuccess = () => done(r.result);
  r.onerror = () => { db = undefined; fail(new Error("This browser won't let the page save anything. A private window can cause that.")); };
}));
async function run(store, mode, f) {
  const t = (await open()).transaction(store, mode), r = f(t.objectStore(store));
  return new Promise((done, fail) => {
    t.oncomplete = () => done(r.result);
    t.onerror = t.onabort = () => fail(new Error(t.error?.name === 'QuotaExceededError' ? 'This browser is out of space. Delete a moment, then try again.' : `Saving didn't work: ${t.error?.message}`));
  });
}
export const get = (store, key) => run(store, 'readonly', (s) => s.get(key));
export const all = (store) => run(store, 'readonly', (s) => s.getAll());
export const put = (store, value, key) => run(store, 'readwrite', (s) => s.put(value, key));
export const drop = (store, key) => run(store, 'readwrite', (s) => s.delete(key));
