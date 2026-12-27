/**
 * People Power services (petition review, letters) — admin console client.
 *
 * Contract: /root/experthub-admin/plans/pp-services-api.md ("Admin routes").
 * Every call goes through our own Next.js API routes under
 * `/api/admin/pp-requests*` and `/api/admin/pp-prices`, which attach the
 * server-only ADMIN_API_KEY and forward the admin's session token — the same
 * route the governance screens use (see `adminProxy.ts`).
 *
 * The backend may still be rolling out, so every reader here is defensive:
 * missing fields fall back to sensible defaults instead of crashing a screen.
 */
import { request } from "@/lib/adminApi"
import type { Tone } from "@/components/ui/admin-kit"

/* --------------------------------- types --------------------------------- */

export type PpType = "review" | "letter"
export type PpTier = "standard" | "urgent"
export type PpStatus =
  | "awaiting_payment"
  | "paid"
  | "assigned"
  | "in_progress"
  | "needs_info"
  | "draft_ready"
  | "sent"
  | "delivered"
  | "closed"
  | "refunded"
  | "cancelled"

export interface PpAttachment {
  name: string
  url?: string
  /** Short-lived signed link for private (Cloudinary `authenticated`) files. */
  signedUrl?: string
  publicId?: string
  bytes?: number
  mime?: string
}

export interface PpChecklistItem {
  item: string
  ok: boolean
  note?: string
}

export interface PpSuggestedEdits {
  title?: string
  aim?: string
  body?: string
}

export interface PpLetter {
  subject: string
  body: string
  recipientEmail?: string
  approvedAt?: string | null
  sentAt?: string | null
  sentTo?: string
  messageId?: string
}

export interface PpMessage {
  from: "member" | "staff"
  text: string
  at: string
  attachments?: PpAttachment[]
  /** Optional: staff author name when the backend provides it. */
  by?: string
}

export interface PpTimelineEntry {
  at: string
  status: PpStatus | string
  by: "member" | "staff" | "system" | string
  note?: string
}

export interface PpInternalNote {
  at: string
  by: string
  text: string
}

export interface PpUser {
  _id?: string
  id?: string
  name?: string
  email?: string
  phone?: string
  smsPhone?: string
  image?: string
}

export interface PpPetition {
  _id?: string
  id?: string
  title?: string
  slug?: string
  aim?: string
  body?: string
  target?: string
  status?: string
}

export interface PpRequest {
  _id?: string
  id?: string
  ref: string
  type: PpType
  tier: PpTier
  userId: string
  petitionId?: string
  site?: string
  intake?: {
    note?: string
    recipientName?: string
    recipientEmail?: string
    recipientAddress?: string
    demand?: string
    facts?: string
    deadline?: string
  }
  attachments?: PpAttachment[]
  consent?: { acceptedAt?: string; textVersion?: string; letterAuthorisation?: boolean }
  /** NGN requests (and every request made before USD pricing) carry priceKobo. */
  priceKobo?: number
  /** Amount in minor units of `currency` (kobo / cents); newer backend. */
  priceMinor?: number
  currency?: string
  payment?: {
    method?: "paystack" | "wallet" | "stripe"
    reference?: string
    sessionId?: string
    paidAt?: string
    status?: "pending" | "paid" | "refunded"
  }
  status: PpStatus
  assignee?: { adminId: string; name?: string } | null
  dueAt?: string | null
  deliverable?: {
    checklist?: PpChecklistItem[]
    notes?: string
    suggestedEdits?: PpSuggestedEdits
    deliveredAt?: string
    letter?: PpLetter
  }
  memberResponse?: { action: string; note?: string; at: string } | null
  revisionsUsed?: number
  messages?: PpMessage[]
  timeline?: PpTimelineEntry[]
  internalNotes?: PpInternalNote[]
  createdAt?: string
  updatedAt?: string
  /** List rows: the contract says these are joined in; names not fixed yet. */
  user?: PpUser
  petition?: PpPetition
  userName?: string
  userEmail?: string
  petitionTitle?: string
  petitionSlug?: string
}

export interface PpListResponse {
  items: PpRequest[]
  total: number
  /** Not in contract v1 (see pp-services-api-changes.md); used when present. */
  counts?: Partial<Record<PpStatus | "all" | "overdue", number>>
  page?: number
  limit?: number
}

export interface PpDetailResponse {
  request: PpRequest
  user?: PpUser | null
  petition?: PpPetition | null
}

export interface PpPrice {
  code: string
  type: PpType
  tier: PpTier
  name: string
  description?: string
  /** Kept by the backend for older clients (= prices.NGN). */
  priceKobo: number
  /** Minor units per currency: NGN in kobo (members in Nigeria), USD in cents (every other country). */
  prices?: Partial<Record<PpCurrency, number>>
  turnaroundHours: number
  active: boolean
  /** Optional backend hint that this row still holds the seeded value. */
  placeholder?: boolean
}

/** Members in Nigeria pay in NGN; members everywhere else (and signed-out visitors) see USD. */
export type PpCurrency = "NGN" | "USD"
export const PP_CURRENCIES: PpCurrency[] = ["NGN", "USD"]

/* ------------------------------- constants ------------------------------- */

export const PP_SITE_URL = "https://peoplespower.live"

export const STATUS_META: Record<PpStatus, { label: string; tone: Tone }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "neutral" },
  paid: { label: "New (unassigned)", tone: "warning" },
  assigned: { label: "Assigned", tone: "info" },
  in_progress: { label: "In progress", tone: "info" },
  needs_info: { label: "Needs info", tone: "accent" },
  draft_ready: { label: "Draft ready", tone: "accent" },
  sent: { label: "Letter sent", tone: "success" },
  delivered: { label: "Delivered", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
  refunded: { label: "Refunded", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
}

/** Order used by the status tabs (work queue first). */
export const STATUS_ORDER: PpStatus[] = [
  "paid",
  "assigned",
  "in_progress",
  "needs_info",
  "draft_ready",
  "sent",
  "delivered",
  "closed",
  "refunded",
  "awaiting_payment",
  "cancelled",
]

/** Statuses where the clock has stopped (never "overdue"). */
export const DONE_STATUSES: PpStatus[] = [
  "sent",
  "delivered",
  "closed",
  "refunded",
  "cancelled",
]

/** Statuses where staff can no longer act on the request. */
export const LOCKED_STATUSES: PpStatus[] = ["closed", "refunded", "cancelled", "awaiting_payment"]

export const TYPE_LABEL: Record<PpType, string> = {
  review: "Petition review",
  letter: "Legal letter",
}

/** Seeded placeholder prices from the contract (kobo). */
export const PLACEHOLDER_PRICES_KOBO: Record<string, number> = {
  review_standard: 500000,
  review_urgent: 1000000,
  letter_standard: 1000000,
  letter_urgent: 2000000,
}
/** Seeded placeholder USD prices from the contract (cents): $5 / $10 / $10 / $20. */
export const PLACEHOLDER_PRICES_CENTS: Record<string, number> = {
  review_standard: 500,
  review_urgent: 1000,
  letter_standard: 1000,
  letter_urgent: 2000,
}
export const PLACEHOLDER_PRICES: Record<PpCurrency, Record<string, number>> = {
  NGN: PLACEHOLDER_PRICES_KOBO,
  USD: PLACEHOLDER_PRICES_CENTS,
}

export const DEFAULT_REVIEW_CHECKLIST = [
  "Facts are clear and accurate",
  "Right target",
  "Respectful tone",
  "No defamation risk",
  "Evidence attached",
  "Follows petition rules",
]

/** The line the backend requires in every letter (contract: send-letter). */
export function letterDisclaimer(memberName?: string): string {
  const name = (memberName || "").trim() || "the member"
  return `This letter is sent by People Power at the request of ${name}. People Power is not a law firm.`
}

/** Split a saved letter body into the editable part and the locked line. */
export function stripDisclaimer(body: string, memberName?: string): string {
  const text = String(body || "")
  const exact = letterDisclaimer(memberName)
  const generic = /\n*\s*This letter is sent by People Power at the request of [^\n]*People Power is not a law firm\.\s*$/
  if (text.trimEnd().endsWith(exact)) {
    return text.trimEnd().slice(0, -exact.length).trimEnd()
  }
  return text.replace(generic, "").trimEnd()
}

export function withDisclaimer(body: string, memberName?: string): string {
  return `${stripDisclaimer(body, memberName).trimEnd()}\n\n${letterDisclaimer(memberName)}`
}

/* -------------------------------- helpers -------------------------------- */

export const requestId = (r?: { _id?: string; id?: string } | null) =>
  String(r?._id || r?.id || "")

export function formatNaira(kobo?: number | null): string {
  return formatMoney(kobo, "NGN")
}

export const CURRENCY_SYMBOL: Record<PpCurrency, string> = { NGN: "₦", USD: "$" }

/** Minor units (kobo / cents) as money: ₦5,000 / $5 / $12.50. */
export function formatMoney(minor?: number | null, currency: string = "NGN"): string {
  if (minor === undefined || minor === null || Number.isNaN(Number(minor))) return "—"
  const cur = String(currency || "NGN").toUpperCase()
  const major = Number(minor) / 100
  try {
    return new Intl.NumberFormat(cur === "NGN" ? "en-NG" : "en-US", {
      style: "currency",
      currency: cur,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: major % 1 ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(major)
  } catch {
    return `${cur} ${major.toLocaleString("en", { maximumFractionDigits: 2 })}`
  }
}

/** A request's amount in its own currency: priceMinor + currency (newer backend), else priceKobo in NGN. */
export function requestAmount(r?: Pick<PpRequest, "priceMinor" | "priceKobo" | "currency"> | null): { minor: number; currency: string } | null {
  if (!r) return null
  const cur = String(r.currency || "NGN").toUpperCase()
  if (typeof r.priceMinor === "number") return { minor: r.priceMinor, currency: cur }
  if (typeof r.priceKobo === "number") return { minor: r.priceKobo, currency: cur }
  return null
}
export function formatRequestAmount(r?: Pick<PpRequest, "priceMinor" | "priceKobo" | "currency"> | null): string {
  const a = requestAmount(r)
  return a ? formatMoney(a.minor, a.currency) : "—"
}

/** Which gateway took the payment, for labels ("Paystack", "Stripe (card)", "Wallet"). */
export function gatewayLabel(method?: string | null): string {
  if (method === "wallet") return "Wallet"
  if (method === "paystack") return "Paystack"
  if (method === "stripe") return "Stripe (card)"
  return method || "—"
}

export function isOverdue(r: Pick<PpRequest, "dueAt" | "status">, now = Date.now()): boolean {
  if (!r?.dueAt) return false
  if (DONE_STATUSES.includes(r.status)) return false
  const due = new Date(r.dueAt).getTime()
  return Number.isFinite(due) && due < now
}

/** "in 5h", "2d ago" etc. */
export function relativeTime(value?: string | null, now = Date.now()): string {
  if (!value) return "—"
  const t = new Date(value).getTime()
  if (!Number.isFinite(t)) return "—"
  const diff = t - now
  const abs = Math.abs(diff)
  const mins = Math.round(abs / 60000)
  let out: string
  if (mins < 1) return "just now"
  if (mins < 60) out = `${mins}m`
  else if (mins < 60 * 48) out = `${Math.round(mins / 60)}h`
  else out = `${Math.round(mins / 1440)}d`
  return diff > 0 ? `in ${out}` : `${out} ago`
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/** Compact "27 Dec, 08:08" for dense table cells. */
export function formatShort(value?: string | null): string {
  if (!value) return "—"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return "—"
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  return `${date}, ${time}`
}

export function memberOf(r: PpRequest, user?: PpUser | null) {
  return {
    name: user?.name || r.user?.name || r.userName || "Unknown member",
    email: user?.email || r.user?.email || r.userEmail || "",
    phone: user?.smsPhone || user?.phone || r.user?.smsPhone || r.user?.phone || "",
  }
}

export function petitionOf(r: PpRequest, petition?: PpPetition | null) {
  const p = petition || r.petition || null
  const title = p?.title || r.petitionTitle || ""
  const slug = p?.slug || r.petitionSlug || ""
  return {
    title,
    slug,
    url: slug ? `${PP_SITE_URL}/campaigns/${slug}` : "",
    aim: p?.aim || "",
    body: p?.body || "",
    target: p?.target || "",
  }
}

/* --------------------------------- calls --------------------------------- */

const qs = (params: Record<string, any>) => {
  const s = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") s.set(k, String(v))
  })
  const out = s.toString()
  return out ? `?${out}` : ""
}

const enc = encodeURIComponent

export const ppApi = {
  list: (params: { status?: string; type?: string; q?: string; page?: number } = {}) =>
    request<PpListResponse>(`/api/admin/pp-requests${qs(params)}`).then((d) => ({
      ...d,
      items: Array.isArray(d?.items) ? d.items : [],
      total: Number(d?.total) || 0,
    })),

  get: (id: string) => request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}`),

  assign: (id: string, adminId: string) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/assign`, {
      method: "POST",
      body: JSON.stringify({ adminId }),
    }),

  setStatus: (id: string, status: "in_progress" | "needs_info" | "closed", note?: string) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status, note: note || undefined }),
    }),

  deliverReview: (
    id: string,
    payload: { checklist: PpChecklistItem[]; notes: string; suggestedEdits: PpSuggestedEdits },
  ) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/review`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  saveLetter: (id: string, payload: { subject: string; body: string; recipientEmail: string }) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/letter`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  sendLetter: (id: string) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/send-letter`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  message: (id: string, text: string) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/messages`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  note: (id: string, text: string) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/notes`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  refund: (id: string, reason: string) =>
    request<PpDetailResponse>(`/api/admin/pp-requests/${enc(id)}/refund`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  prices: () =>
    request<{ items: PpPrice[] }>(`/api/admin/pp-prices`).then((d) => ({
      items: Array.isArray(d?.items) ? d.items : Array.isArray(d as any) ? (d as any) : [],
    })),

  savePrices: (items: PpPrice[]) =>
    request<{ items: PpPrice[] }>(`/api/admin/pp-prices`, {
      method: "PUT",
      body: JSON.stringify({ items }),
    }),
}
