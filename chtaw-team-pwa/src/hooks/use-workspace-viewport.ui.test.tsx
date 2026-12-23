import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindWorkspaceViewport } from "./use-workspace-viewport";

let nativeHeight: number;
let viewport: EventTarget & { height: number; offsetTop: number; scale: number };
let workspace: HTMLDivElement;
let dispose: () => void;
let hidden: boolean;
let resizeProbe: () => void;
const flush = () => vi.advanceTimersByTime(500);
const resize = () => { viewport.dispatchEvent(new Event("resize")); flush(); };
function edit() {
  const textarea = workspace.querySelector("textarea")!;
  textarea.focus(); flush();
  return textarea;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resizeProbe = callback; }
    observe() {} disconnect() {}
  });
  hidden = false;
  nativeHeight = 800;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return new DOMRect(0, 0, 390, this.hasAttribute("data-workspace-viewport-probe") ? nativeHeight : 0);
  });
  viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
  workspace = document.createElement("div");
  workspace.innerHTML = '<textarea aria-label="Message">Brouillon</textarea><input type="checkbox"><input type="text" readonly>';
  document.body.append(workspace);
  dispose = bindWorkspaceViewport(workspace);
});
afterEach(() => {
  dispose(); workspace.remove();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe("workspace viewport lifecycle", () => {
  it("ignores a stale visual viewport without an editable focus", () => {
    viewport.height = 480; viewport.offsetTop = 20; resize();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
    expect(workspace.style.getPropertyValue("--viewport-top")).toBe("");
  });
  it("fits an overlay keyboard and removes stale geometry on blur without sending or changing a draft", () => {
    const textarea = edit();
    viewport.height = 480; viewport.offsetTop = 20; resize();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("480px");
    expect(workspace.style.getPropertyValue("--viewport-top")).toBe("20px");
    expect(workspace.dataset.keyboardOpen).toBe("true");
    textarea.blur(); flush();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
    expect(workspace.dataset.keyboardOpen).toBeUndefined();
    expect(textarea.value).toBe("Brouillon");
  });
  it("restores native height when the keyboard closes but focus remains", () => {
    const textarea = edit(); viewport.height = 480; resize();
    viewport.height = 800; resize();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
    expect(document.activeElement).toBe(textarea);
  });
  it("lets resizes-content browsers size the frame natively", () => {
    edit(); nativeHeight = 480; viewport.height = 480; resize();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
  });
  it("does not turn pinch zoom into a keyboard resize", () => {
    edit(); viewport.height = 400; viewport.scale = 2; resize();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
  });
  it.each([0, -1, NaN, Infinity])("ignores invalid/transient visual heights: %s", height => {
    edit(); viewport.height = height; resize();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
  });
  it("does not reserve keyboard space for non-editing controls", () => {
    viewport.height = 400;
    for (const input of workspace.querySelectorAll("input")) {
      input.focus(); resize();
      expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
    }
  });
  it.each(["pageshow", "focus", "orientationchange", "resize"])("remeasures on %s even without a visual resize event", event => {
    edit(); viewport.height = 400; resize();
    viewport.height = 600;
    window.dispatchEvent(new Event(event)); flush();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("600px");
  });
  it("drops keyboard geometry in the background and recovers after visibility changes", () => {
    edit(); viewport.height = 400; resize();
    hidden = true; document.dispatchEvent(new Event("visibilitychange")); flush();
    expect(workspace.dataset.keyboardOpen).toBeUndefined();
    hidden = false; viewport.height = 800;
    document.dispatchEvent(new Event("visibilitychange")); flush();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
  });
  it("remeasures native viewport changes independently of visual events", () => {
    edit(); viewport.height = 480; resize();
    nativeHeight = 480; resizeProbe(); flush();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
  });
  it("cleans up the probe, listeners, pending callbacks and inline overrides", () => {
    edit(); viewport.height = 400; resize();
    window.dispatchEvent(new Event("orientationchange"));
    dispose();
    expect(document.querySelector("[data-workspace-viewport-probe]")).toBeNull();
    viewport.dispatchEvent(new Event("resize")); flush();
    expect(workspace.style.getPropertyValue("--keyboard-height")).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });
});
