/**
 * People Power ambassador applications — admin console client.
 * Contract: /root/experthub-admin/plans/pp-services-api.md ("# Ambassadors").
 * Calls go through our own Next.js API routes (`/api/admin/pp-ambassadors*`),
 * which add the server-only ADMIN_API_KEY (see adminProxy.ts).
 */
import { request } from "@/lib/adminApi"
import type { Tone } from "@/components/ui/admin-kit"

export type AmbStatus = "pending" | "approved" | "rejected" | "withdrawn"

export interface AmbUser {
  _id?: string
  id?: string
  name?: string
  email?: string
  image?: string
  phone?: string
  country?: string
  accountType?: string
  createdAt?: string
}

export interface AmbApplication {
  _id?: string
  id?: string
  userId: string
  site?: string
  status: AmbStatus
  phone?: string
  country?: string
  state?: string
  city?: string
  occupation?: string
  organisation?: string
  /** Keys per contract: x, instagram, tiktok, linkedin, plus one more network. */
  socialLinks?: Record<string, string | undefined>
  followersApprox?: number | string
  causes?: string[]
  motivation?: string
  experience?: string
  hoursPerWeek?: number | string
  languages?: string[]
  agreedAt?: string
  termsVersion?: string
  reviewedBy?: string | { adminId?: string; name?: string }
  reviewedAt?: string
  reviewNote?: string
  timeline?: { at: string; status: string; by?: string; note?: string }[]
  createdAt?: string
  updatedAt?: string
  /** List rows: user name/email joined in (field names not fixed in the contract). */
  user?: AmbUser
  userName?: string
  userEmail?: string
}

export interface AmbListResponse {
  items: AmbApplication[]
  total: number
  counts?: Partial<Record<AmbStatus | "all", number>>
  limit?: number
}

export interface AmbDetailResponse {
  application: AmbApplication
  user?: AmbUser | null
  /** Backend sends https://peoplespower.live/user?page=<userId>. */
  profileUrl?: string
}

export const AMB_STATUS_META: Record<AmbStatus, { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
}
export const AMB_STATUSES: AmbStatus[] = ["pending", "approved", "rejected", "withdrawn"]

export const PP_PROFILE_URL = (userId: string) =>
  `https://peoplespower.live/user?page=${encodeURIComponent(userId)}`

export const ambId = (a?: { _id?: string; id?: string } | null) => String(a?._id || a?.id || "")

export function applicantOf(a: AmbApplication, user?: AmbUser | null) {
  return {
    name: user?.name || a.user?.name || a.userName || "Unknown member",
    email: user?.email || a.user?.email || a.userEmail || "",
    image: user?.image || a.user?.image || "",
  }
}

export const locationOf = (a: AmbApplication) => [a.city, a.state, a.country].filter(Boolean).join(", ")

/** Accepts `{ application, user }`, `{ item, user }` or a bare application. */
function normaliseDetail(d: any): AmbDetailResponse {
  const application = d?.application || d?.item || d?.request || (d?.userId ? d : null)
  return { application, user: d?.user ?? application?.user ?? null, profileUrl: d?.profileUrl } as AmbDetailResponse
}

const qs = (params: Record<string, any>) => {
  const s = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") s.set(k, String(v))
  })
  const out = s.toString()
  return out ? `?${out}` : ""
}

export const ambApi = {
  list: (params: { status?: string; q?: string; page?: number } = {}) =>
    request<AmbListResponse>(`/api/admin/pp-ambassadors${qs(params)}`).then((d) => ({
      ...d,
      items: Array.isArray(d?.items) ? d.items : [],
      total: Number(d?.total) || 0,
    })),
  get: (id: string) =>
    request<any>(`/api/admin/pp-ambassadors/${encodeURIComponent(id)}`).then(normaliseDetail),
  decide: (id: string, status: "approved" | "rejected", note?: string) =>
    request<any>(`/api/admin/pp-ambassadors/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      body: JSON.stringify({ status, note: note || undefined }),
    }).then(normaliseDetail),
}
