import type { Message } from "@/types";

type Anchor = { id: string; offset: number };
const key = (message: Message) => `${message.createdAt}:${message.id}`;

/** Owns only the message viewport. Browser anchoring is disabled on that viewport
 * so explicit reading anchors remain exact across prepends and delayed media. */
export class ConversationScroll {
  private following = true;
  private initialized = false;
  private disposed = false;
  private known = new Set<string>();
  private tail = "";
  private unread = new Set<string>();
  private anchors: Anchor[] = [];
  private loadingOlder = false;
  private frame = 0;
  private olderFrame = 0;
  private focused = "";
  private clientHeight = 0;
  private contentHeight = 0;
  private observer?: ResizeObserver;
  canLoadOlder = false;
  historyLoading = false;
  fetchOlder: () => Promise<void> = async () => {};

  constructor(private viewport: HTMLElement, content: HTMLElement, private ownerId: string, private notify: (count: number) => void) {
    viewport.addEventListener("scroll", this.onScroll, { passive: true });
    viewport.addEventListener("load", this.settle, true);
    window.addEventListener("resize", this.schedule);
    window.visualViewport?.addEventListener("resize", this.schedule);
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(this.settle);
      this.observer.observe(content); this.observer.observe(viewport);
    }
  }
  private capture() {
    const top = this.viewport.getBoundingClientRect().top;
    this.anchors = [...this.viewport.querySelectorAll<HTMLElement>("[data-message-id]")]
      .filter(node => node.getBoundingClientRect().bottom > top)
      .slice(0, 4).map(node => ({ id: node.dataset.messageId!, offset: node.getBoundingClientRect().top - top }));
    this.clientHeight = this.viewport.clientHeight;
    this.contentHeight = this.viewport.scrollHeight;
  }
  private restore() {
    const top = this.viewport.getBoundingClientRect().top;
    for (const anchor of this.anchors) {
      const node = document.getElementById(`message-${anchor.id}`);
      if (!node || !this.viewport.contains(node)) continue;
      this.viewport.scrollTop += node.getBoundingClientRect().top - top - anchor.offset;
      break;
    }
  }
  private clearUnread() {
    if (this.unread.size) { this.unread.clear(); this.notify(0); }
  }
  followLatest = () => {
    if (this.disposed) return;
    this.following = true;
    this.viewport.scrollTop = this.viewport.scrollHeight;
    this.clearUnread(); this.capture();
  };
  private onScroll = () => {
    // iOS can dispatch a scroll before ResizeObserver when the keyboard shrinks
    // the viewport. Keep the previous follow intent across that geometry change.
    if (this.initialized && (this.clientHeight !== this.viewport.clientHeight || this.contentHeight !== this.viewport.scrollHeight)) {
      this.settle(); this.capture(); return;
    }
    this.following = this.viewport.scrollHeight - this.viewport.clientHeight - this.viewport.scrollTop <= 100;
    if (this.following) this.clearUnread();
    this.capture();
    if (!this.following && this.viewport.scrollTop <= 64) void this.loadOlder();
  };
  private settle = () => {
    if (!this.initialized || this.disposed) return;
    if (this.following && !this.loadingOlder) this.followLatest(); else this.restore();
    this.clientHeight = this.viewport.clientHeight;
    this.contentHeight = this.viewport.scrollHeight;
  };
  private schedule = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.settle);
  };
  loadOlder = async () => {
    if (!this.canLoadOlder || this.historyLoading || this.loadingOlder || this.disposed) return;
    this.capture(); this.following = false; this.loadingOlder = true;
    try { await this.fetchOlder(); }
    finally {
      if (!this.disposed) this.olderFrame = requestAnimationFrame(() => {
        this.loadingOlder = false;
        if (this.following) this.followLatest(); else this.restore();
      });
    }
  };
  update(messages: Message[], loaded: boolean, focusRequested: boolean, targetId?: string) {
    if (this.disposed) return;
    if (focusRequested && targetId && this.focused !== targetId) {
      const target = document.getElementById(`message-${targetId}`);
      if (target && this.viewport.contains(target)) {
        this.viewport.scrollTop += target.getBoundingClientRect().top - this.viewport.getBoundingClientRect().top - this.viewport.clientHeight / 2 + target.getBoundingClientRect().height / 2;
        this.following = false; this.focused = targetId; this.capture(); this.initialized = true;
        this.known = new Set(messages.map(message => message.id));
        this.tail = messages.length ? key(messages[messages.length - 1]) : "";
      }
    }
    if (!this.initialized && focusRequested) return;
    if (!this.initialized && !loaded && !messages.length) return;
    const additions = messages.filter(message => !this.known.has(message.id) && key(message) > this.tail);
    if (!this.initialized || (!this.loadingOlder && (this.following || additions.some(message => message.authorId === this.ownerId)))) {
      this.followLatest();
    } else {
      this.restore();
      const before = this.unread.size;
      for (const message of additions) if (message.authorId !== this.ownerId) this.unread.add(message.id);
      for (const id of this.unread) if (!messages.some(message => message.id === id)) this.unread.delete(id);
      if (before !== this.unread.size) this.notify(this.unread.size);
    }
    this.initialized = true;
    this.known = new Set(messages.map(message => message.id));
    this.tail = messages.length ? key(messages[messages.length - 1]) : "";
    this.capture();
  }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.frame); cancelAnimationFrame(this.olderFrame); this.observer?.disconnect();
    this.viewport.removeEventListener("scroll", this.onScroll);
    this.viewport.removeEventListener("load", this.settle, true);
    window.removeEventListener("resize", this.schedule);
    window.visualViewport?.removeEventListener("resize", this.schedule);
  }
}
