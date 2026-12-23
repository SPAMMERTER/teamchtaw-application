import { api, collectPages, type Page } from "./api-client";

export interface SessionCalendarEntry {
  id: string;
  userId: string;
  sessionId: string;
  selectedSlotId: string | null;
  status: "UPCOMING" | "COMPLETED" | "CANCELLED";
  temporalStatus?: "UPCOMING" | "IN_PROGRESS" | "PAST" | "CANCELLED" | null;
  attendanceLocked?: boolean;
  title: string;
  description: string;
  organizer: { id: string; firstName: string; lastName: string };
  groups: { id: string; name: string }[];
  slots: { id: string; label: string; startsAt: string | null; endsAt: string | null }[];
}

export const calendarService = {
  month: (month: string, signal?: AbortSignal) => collectPages<SessionCalendarEntry>(cursor => api.request<Page<SessionCalendarEntry>>(
    `/calendar/me?limit=100&month=${encodeURIComponent(month)}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""), { signal },
  )),
  all: (signal?: AbortSignal) => collectPages<SessionCalendarEntry>(cursor => api.request<Page<SessionCalendarEntry>>(
    "/calendar/me?limit=100" + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""), { signal },
  )),
};
