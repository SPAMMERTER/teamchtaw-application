import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConversationScroll } from "@/features/conversation-scroll";
import type { Message } from "@/types";

const message = (i: number, authorId = "other"): Message => ({ id: `m-${i}`, groupId: "group", authorId, kind: "text", text: "Message " + i, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() });
const controllers: ConversationScroll[] = [];
let resize: () => void;
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { constructor(cb: () => void) { resize = cb; } observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => { controllers.forEach(controller => controller.dispose()); controllers.length = 0; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
function fixture() {
  const viewport = document.createElement("div"), content = document.createElement("div");
  viewport.append(content); document.body.append(viewport);
  let height = 0, top = 0, clientHeight = 300;
  Object.defineProperties(viewport, { clientHeight: { get: () => clientHeight }, scrollHeight: { get: () => height }, scrollTop: { get: () => top, set: value => { top = Math.max(0, Math.min(value, height - clientHeight)); } } });
  viewport.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300 }) as DOMRect;
  const offsets = new Map<string, number>();
  const render = (messages: Message[], extra = 0) => {
    height = messages.length * 100 + extra;
    content.replaceChildren(...messages.map((item, index) => {
      offsets.set(item.id, index * 100 + (index > 0 ? extra : 0));
      const node = document.createElement("div"); node.id = "message-" + item.id; node.dataset.messageId = item.id;
      node.getBoundingClientRect = () => ({ top: 100 + offsets.get(item.id)! - top, bottom: 200 + offsets.get(item.id)! - top, height: 100 }) as DOMRect;
      return node;
    }));
  };
  const notify = vi.fn(); const controller = new ConversationScroll(viewport, content, "me", notify); controllers.push(controller);
  return { viewport, render, notify, controller, keyboard: (value: number) => { clientHeight = value; viewport.dispatchEvent(new Event("scroll")); }, read: (value: number) => { viewport.scrollTop = value; viewport.dispatchEvent(new Event("scroll")); } };
}
it("positions the initial latest page before paint using only the message viewport", () => {
  const f = fixture(), messages = Array.from({ length: 30 }, (_, i) => message(i)); f.render(messages); f.controller.update(messages, true, false);
  expect(f.viewport.scrollTop).toBe(2700); expect(document.documentElement.scrollTop).toBe(0);
});
it("follows incoming messages near the bottom and own sends while reading older messages", () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i)); f.render(rows); f.controller.update(rows, true, false);
  f.read(2650); rows.push(message(30)); f.render(rows); f.controller.update(rows, true, false); expect(f.viewport.scrollTop).toBe(2800);
  f.read(1000); rows.push(message(31, "me")); f.render(rows); f.controller.update(rows, true, false); expect(f.viewport.scrollTop).toBe(2900);
});
it("preserves reading position, counts distinct incoming messages, and clears on return to bottom", () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i)); f.render(rows); f.controller.update(rows, true, false); f.read(1000);
  rows.push(message(30), message(31)); f.render(rows); f.controller.update(rows, true, false); f.controller.update(rows, true, false);
  expect(f.viewport.scrollTop).toBe(1000); expect(f.notify).toHaveBeenLastCalledWith(2);
  f.controller.followLatest(); expect(f.viewport.scrollTop).toBe(2900); expect(f.notify).toHaveBeenLastCalledWith(0);
});
it("anchors the same message at the same offset after prepending an older page", async () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i + 30)); f.render(rows); f.controller.update(rows, true, false); f.read(1000);
  f.controller.canLoadOlder = true;
  f.controller.fetchOlder = vi.fn(async () => { rows.unshift(...Array.from({ length: 30 }, (_, i) => message(i))); f.render(rows); f.controller.update(rows, true, false); });
  await f.controller.loadOlder(); expect(f.viewport.scrollTop).toBe(4000); expect(f.notify).not.toHaveBeenCalled();
});
it("pins delayed media and keyboard resize to bottom, but preserves an older reading anchor", () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i)); f.render(rows); f.controller.update(rows, true, false);
  f.render(rows, 200); resize(); expect(f.viewport.scrollTop).toBe(2900);
  f.read(1000); f.render(rows, 300); resize(); expect(f.viewport.scrollTop).toBe(1100);
});
it("keeps a focused notification message centered instead of jumping to latest", () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i)); f.render(rows); f.controller.update(rows, true, true, "m-10");
  expect(f.viewport.scrollTop).toBe(900); expect(f.notify).not.toHaveBeenCalled();
});
it("serializes automatic older-page requests", async () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i)); f.render(rows); f.controller.update(rows, true, false);
  let done!: () => void; f.controller.canLoadOlder = true; f.controller.fetchOlder = vi.fn(() => new Promise<void>(resolve => { done = resolve; }));
  f.read(0); f.read(0); expect(f.controller.fetchOlder).toHaveBeenCalledTimes(1); done(); await Promise.resolve();
});
it("keeps follow intent when iOS scroll fires before the keyboard resize observer", () => {
  const f = fixture(), rows = Array.from({ length: 30 }, (_, i) => message(i)); f.render(rows); f.controller.update(rows, true, false);
  f.keyboard(140); expect(f.viewport.scrollTop).toBe(2860);
  f.read(1000); f.keyboard(100); expect(f.viewport.scrollTop).toBe(1000);
});
