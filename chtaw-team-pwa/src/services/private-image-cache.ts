import { api } from "./api-client";

type Lease = { refs: number; controller: AbortController; promise: Promise<string>; url?: string; group?: string };
const images = new Map<string, Lease>();
function discard(key: string, entry: Lease) {
  entry.controller.abort();
  if (entry.url) URL.revokeObjectURL(entry.url);
  if (images.get(key) === entry) images.delete(key);
}
export function clearPrivateImages() {
  for (const [key, entry] of images) discard(key, entry);
}
api.onClear(clearPrivateImages);

// Only mounted consumers retain a lease. No disk, localStorage or service-worker cache.
export function acquirePrivateImage(src: string, owner: string) {
  const key = `${api.getSessionVersion()}:${owner}:${src}`;
  let entry = images.get(key);
  if (!entry) {
    const controller = new AbortController();
    const created: Lease = { refs: 0, controller, promise: Promise.resolve("") };
    created.promise = api.blob(src.slice("/api/v1".length), undefined, controller.signal).then(blob => {
      if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
      created.url = URL.createObjectURL(blob);
      return created.url;
    });
    entry = created; images.set(key, entry);
  }
  entry.refs++;
  const leased = entry;
  let released = false;
  return { promise: entry.promise, release: () => {
    if (released) return; released = true; leased.refs--;
    queueMicrotask(() => { if (leased.refs === 0) discard(key, leased); });
  } };
}
