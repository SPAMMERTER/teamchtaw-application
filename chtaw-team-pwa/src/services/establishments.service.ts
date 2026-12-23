import { api } from "./api-client";

export interface Establishment { id: string; name: string; linkedAccounts?: number }
const endpoint = "/admin/establishments";
export const establishmentsService = {
  list: () => api.request<Establishment[]>(endpoint),
  get: (id: string) => api.request<Establishment>(`${endpoint}/${encodeURIComponent(id)}`),
  create: (name: string) => api.request<Establishment>(endpoint, { method: "POST", body: JSON.stringify({ name }) }),
  update: (id: string, name: string) => api.request<Establishment>(`${endpoint}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  remove: (id: string, expectedLinkedAccounts: number) => api.request<{ detachedAccounts: number }>(`${endpoint}/${encodeURIComponent(id)}`, { method: "DELETE", body: JSON.stringify({ expectedLinkedAccounts }) }),
};
