import { api } from "./api-client";
export interface SharedMedia {
  id: string; mediaId: string; createdAt: string; width: number; height: number; groupId?: string;
  thumbnailUrl: string; originalUrl: string;
  sender?: { id: string; firstName: string; lastName: string };
}
export interface MediaPage { items: SharedMedia[]; nextCursor: string | null; hasMore: boolean }
export interface MediaSummary { items: SharedMedia[]; total: number }
export const mediaService = {
  summary: (group: string, signal?: AbortSignal) => api.request<MediaSummary>(`/groups/${encodeURIComponent(group)}/media/summary`, { signal }),
  page: (group: string, cursor?: string | null, signal?: AbortSignal) => api.request<MediaPage>(`/groups/${encodeURIComponent(group)}/media?limit=24${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { signal }),
};
export type MediaChange = { groupId?: string; removedId?: string; removedGroup?: boolean; item?: SharedMedia; reset?: boolean };
const listeners = new Set<(event: MediaChange) => void>();
export const mediaChanges = {
  subscribe(listener: (event: MediaChange) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  emit(event: MediaChange) { listeners.forEach(listener => listener(event)); },
};
