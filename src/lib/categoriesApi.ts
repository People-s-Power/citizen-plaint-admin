/**
 * Admin console -> backend category taxonomy (Settings -> Categories).
 * Calls go through this app's /api/admin/categories routes, which add the server-side
 * ADMIN_API_KEY and forward the signed-in admin's session (categories.manage).
 */
import { request } from "@/lib/adminApi"

export type CategorySite = "peoplespower" | "experthub"

export const SITES: { key: CategorySite; label: string; domain: string }[] = [
  { key: "peoplespower", label: "People Power", domain: "peoplespower.live" },
  { key: "experthub", label: "ExpertHub", domain: "experthubllc.com" },
]

export interface AdminSubcategory {
  _id: string
  slug: string
  value: string
  name: string
  group: string
  order: number
  active: boolean
}

export interface AdminCategory {
  _id: string
  site: CategorySite
  slug: string
  value: string
  name: string
  short: string
  hint: string
  forOrgs: boolean
  recipient: boolean
  order: number
  active: boolean
  subcategories: AdminSubcategory[]
}

const enc = encodeURIComponent
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body ?? {}) })

export const categoriesApi = {
  list: (site: CategorySite) =>
    request<{ site: CategorySite; categories: AdminCategory[] }>(`/api/admin/categories?site=${enc(site)}`).then((d) => ({
      site: d?.site || site,
      categories: Array.isArray(d?.categories) ? d.categories : [],
    })),
  seed: (site: CategorySite) => request<{ added: number; categories: AdminCategory[] }>(`/api/admin/categories/seed`, json("POST", { site })),
  create: (site: CategorySite, body: Partial<AdminCategory>) => request<AdminCategory>(`/api/admin/categories`, json("POST", { ...body, site })),
  update: (id: string, body: Partial<AdminCategory>) => request<AdminCategory>(`/api/admin/categories/${enc(id)}`, json("PATCH", body)),
  deactivate: (id: string) => request<AdminCategory>(`/api/admin/categories/${enc(id)}`, { method: "DELETE" }),
  reorder: (site: CategorySite, ids: string[]) => request<AdminCategory[]>(`/api/admin/categories/reorder`, json("PUT", { site, ids })),
  addSub: (id: string, body: { name: string; group?: string; slug?: string }) =>
    request<AdminCategory>(`/api/admin/categories/${enc(id)}/subcategories`, json("POST", body)),
  updateSub: (id: string, subId: string, body: Partial<AdminSubcategory>) =>
    request<AdminCategory>(`/api/admin/categories/${enc(id)}/subcategories/${enc(subId)}`, json("PATCH", body)),
  deactivateSub: (id: string, subId: string) =>
    request<AdminCategory>(`/api/admin/categories/${enc(id)}/subcategories/${enc(subId)}`, { method: "DELETE" }),
  reorderSubs: (id: string, ids: string[]) =>
    request<AdminCategory>(`/api/admin/categories/${enc(id)}/subcategories/reorder`, json("PUT", { ids })),
}
