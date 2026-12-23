"use client";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { Message } from "@/types";
import { ConversationScroll } from "@/features/conversation-scroll";

export function useConversationScroll({ groupId, ownerId, messages, loaded, loading, hasOlder, loadOlder, focusRequested, targetId }: {
  groupId?: string; ownerId?: string; messages: Message[]; loaded: boolean; loading: boolean;
  hasOlder: boolean; loadOlder: () => Promise<void>; focusRequested: boolean; targetId?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null);
  const controller = useRef<ConversationScroll | null>(null);
  const active = useRef("");
  const [notice, setNotice] = useState({ key: "", count: 0 });
  const scope = `${ownerId ?? ""}:${groupId ?? ""}`;
  const viewportRef = useCallback((node: HTMLDivElement | null) => { viewport.current = node; }, []);
  const contentRef = useCallback((node: HTMLDivElement | null) => { content.current = node; }, []);
  useLayoutEffect(() => {
    if (!viewport.current || !content.current || !groupId || !ownerId) return;
    const instance = new ConversationScroll(viewport.current, content.current, ownerId, count => {
      queueMicrotask(() => { if (controller.current === instance) setNotice({ key: scope, count }); });
    });
    controller.current = instance;
    active.current = scope;
    queueMicrotask(() => { if (controller.current === instance) setNotice({ key: scope, count: 0 }); });
    return () => { instance.dispose(); if (controller.current === instance) { controller.current = null; active.current = ""; } };
  }, [scope, groupId, ownerId]);
  useLayoutEffect(() => {
    const instance = controller.current;
    if (!instance) return;
    instance.canLoadOlder = hasOlder; instance.historyLoading = loading; instance.fetchOlder = loadOlder;
    instance.update(messages, loaded, focusRequested, targetId);
  }, [messages, loaded, loading, hasOlder, loadOlder, focusRequested, targetId, scope]);
  return { viewport: viewportRef, content: contentRef, unread: notice.key === scope ? notice.count : 0,
    latest: () => { if (active.current === scope) controller.current?.followLatest(); }, older: () => controller.current?.loadOlder() };
}
