"use client";

import { useEffect, type RefObject } from "react";

function isEditing(element: Element | null) {
  if (element instanceof HTMLTextAreaElement)
    return !element.readOnly && !element.disabled && element.inputMode !== "none";
  if (element instanceof HTMLInputElement)
    return ["text", "search", "email", "url", "tel", "password", "number"].includes(element.type)
      && !element.readOnly && !element.disabled && element.inputMode !== "none";
  return element instanceof HTMLElement && element.isContentEditable;
}

/** Native CSS owns normal sizing. Only compensate for a keyboard that overlays
 * the layout viewport (notably iOS); never persist a visual viewport snapshot. */
export function bindWorkspaceViewport(workspace: HTMLElement) {
  const viewport = window.visualViewport;
  // Measures the native dynamic viewport independently of our keyboard override.
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.setAttribute("data-workspace-viewport-probe", "");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:100vh;height:100dvh;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  let frame = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];

  const clear = () => {
    workspace.style.removeProperty("--keyboard-height");
    workspace.style.removeProperty("--viewport-top");
    delete workspace.dataset.keyboardOpen;
  };
  const update = () => {
    frame = 0;
    const nativeHeight = probe.getBoundingClientRect().height;
    if (document.hidden || !viewport || !isEditing(document.activeElement)
      || Math.abs(viewport.scale - 1) > 0.01
      || !Number.isFinite(viewport.height) || viewport.height <= 0
      || viewport.height >= nativeHeight - 1) {
      clear();
      return;
    }
    const top = Math.max(0, Math.min(viewport.offsetTop, nativeHeight - viewport.height));
    workspace.style.setProperty("--keyboard-height", `${viewport.height}px`);
    workspace.style.setProperty("--viewport-top", `${Number.isFinite(top) ? top : 0}px`);
    workspace.dataset.keyboardOpen = "true";
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const cancelPending = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    timers.forEach(clearTimeout);
    timers = [];
  };
  const settle = () => {
    cancelPending();
    // Drop the previous keyboard geometry before resuming/rechecking focus.
    clear();
    if (document.hidden) return;
    schedule();
    // Keyboard/orientation animations may finish without a final resize event.
    timers = [setTimeout(schedule, 100), setTimeout(schedule, 400)];
  };
  const hide = () => { cancelPending(); clear(); };
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  window.addEventListener("resize", settle);
  window.addEventListener("orientationchange", settle);
  window.addEventListener("pageshow", settle);
  window.addEventListener("pagehide", hide);
  window.addEventListener("focus", settle);
  document.addEventListener("visibilitychange", settle);
  document.addEventListener("focusin", settle);
  document.addEventListener("focusout", settle);
  const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
  observer?.observe(probe);
  update();

  return () => {
    cancelPending();
    clear();
    observer?.disconnect();
    probe.remove();
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", settle);
    window.removeEventListener("orientationchange", settle);
    window.removeEventListener("pageshow", settle);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("focus", settle);
    document.removeEventListener("visibilitychange", settle);
    document.removeEventListener("focusin", settle);
    document.removeEventListener("focusout", settle);
  };
}

export function useWorkspaceViewport(ref: RefObject<HTMLDivElement | null>, enabled: boolean) {
  useEffect(() => {
    if (enabled && ref.current) return bindWorkspaceViewport(ref.current);
  }, [ref, enabled]);
}
