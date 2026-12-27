/**
 * Ambassadors — People Power "Become an Ambassador" applications.
 * Sits next to Users (where Professionals / VAs are listed) and uses the
 * same look: status filter cards with counts, a search toolbar and a table.
 * `?page=ambassadors&application=<id>` opens the detail screen.
 */
import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Button,
  Callout,
  CardsSkeleton,
  CellStack,
  Empty,
  EmptyState,
  FilterCards,
  NoAccess,
  PageHeader,
  Panel,
  RowAction,
  SearchInput,
  StatusPill,
  TBody,
  THead,
  Table,
  TableFooter,
  TableSkeleton,
  Tag,
  Td,
  Th,
  Toolbar,
  Tr,
} from "@/components/ui/admin-kit"
import { cn } from "@/lib/utils"
import { AdminPermission } from "@/lib/adminPermissions"
import { AdminApiError } from "@/lib/adminApi"
import {
  AMB_STATUSES,
  AMB_STATUS_META,
  PP_PROFILE_URL,
  ambApi,
  ambId,
  applicantOf,
  locationOf,
  type AmbApplication,
  type AmbDetailResponse,
  type AmbStatus,
} from "@/lib/ppAmbassadorsApi"
import { formatDateTime, relativeTime } from "@/lib/ppServicesApi"
import { ErrorBox, KeyValue, PpConfirm, Section } from "./PpUi"

type Can = (perm: string | string[]) => boolean
const PAGE_SIZE = 20

export default function PpAmbassadors({ can }: { can: Can }) {
  const router = useRouter()
  const selected = typeof router.query.application === "string" ? router.query.application : ""
  if (!can(AdminPermission.PpAmbassadorsView)) {
    return (
      <Panel>
        <NoAccess permission={AdminPermission.PpAmbassadorsView} />
      </Panel>
    )
  }
  const open = (id: string) =>
    router.push({ query: { ...router.query, page: "ambassadors", application: id } }, undefined, { shallow: true })
  const back = () => {
    const { application: _drop, ...rest } = router.query
    router.push({ query: { ...rest, page: "ambassadors" } }, undefined, { shallow: true })
  }
  return selected ? (
    <AmbassadorDetail id={selected} can={can} onBack={back} />
  ) : (
    <AmbassadorList onOpen={open} />
  )
}

/* --------------------------------- list ---------------------------------- */

function AmbassadorList({ onOpen }: { onOpen: (id: string) => void }) {
  const [status, setStatus] = useState<"all" | AmbStatus>("pending")
  const [search, setSearch] = useState("")
  const [q, setQ] = useState("")
  const [page, setPage] = useState(1)
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])
  useEffect(() => setPage(1), [status, q])

  const list = useQuery({
    queryKey: ["pp", "ambassadors", { status, q, page }],
    queryFn: () => ambApi.list({ status: status === "all" ? undefined : status, q: q || undefined, page }),
    placeholderData: (prev) => prev,
    staleTime: 15 * 1000,
    retry: 1,
  })
  // Counts: from the response when the backend sends them, else one total per status.
  const counts = useQuery({
    queryKey: ["pp", "ambassadors", "counts"],
    staleTime: 60 * 1000,
    queryFn: async () => {
      const first = await ambApi.list({ page: 1 })
      if (first.counts) return { all: first.total, ...first.counts }
      const entries = await Promise.all(
        AMB_STATUSES.map(async (s) => {
          try {
            return [s, (await ambApi.list({ status: s, page: 1 })).total] as const
          } catch {
            return [s, 0] as const
          }
        }),
      )
      return { all: first.total, ...Object.fromEntries(entries) } as Record<string, number>
    },
  })
  const c = (counts.data || {}) as Record<string, number>
  const items = list.data?.items || []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / (list.data?.limit || PAGE_SIZE)))

  return (
    <>
      <PageHeader
        title="Ambassadors"
        description="People Power members who applied to become ambassadors. Review pending applications and approve or reject them — the applicant is notified either way."
        actions={
          <Button variant="secondary" onClick={() => { list.refetch(); counts.refetch() }} loading={list.isFetching && !list.isLoading}>
            Refresh
          </Button>
        }
      />
      <FilterCards
        items={[
          { key: "pending" as const, label: "Pending", count: c.pending ?? 0, tone: "warning" as const },
          { key: "approved" as const, label: "Approved", count: c.approved ?? 0, tone: "success" as const },
          { key: "rejected" as const, label: "Rejected", count: c.rejected ?? 0, tone: "danger" as const },
          { key: "withdrawn" as const, label: "Withdrawn", count: c.withdrawn ?? 0 },
          { key: "all" as const, label: "All applications", count: c.all ?? 0 },
        ]}
        value={status}
        onChange={(k) => setStatus(k as "all" | AmbStatus)}
      />
      <Panel>
        <Toolbar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, email or city…" className="w-full md:w-80" />
          <span className="text-xs text-slate-400 md:ml-auto">
            {list.isFetching ? "Updating…" : total ? `${total.toLocaleString()} application${total === 1 ? "" : "s"}` : ""}
          </span>
        </Toolbar>
        {list.isPending ? (
          <TableSkeleton rows={6} cols={6} />
        ) : list.isError ? (
          <ErrorBox message={(list.error as any)?.message || "The ambassadors service didn't answer."} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title={q ? "No applications match" : status === "pending" ? "No pending applications" : "No applications here"}
            description={
              q
                ? "Try another name or email."
                : "Applications from peoplespower.live/ambassador appear here as members submit them."
            }
          />
        ) : (
          <>
            <ul className="divide-y divide-slate-100 md:hidden">
              {items.map((a) => (
                <AmbCard key={ambId(a)} a={a} onOpen={onOpen} />
              ))}
            </ul>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <tr>
                    <Th>Applicant</Th>
                    <Th>Location</Th>
                    <Th>Causes</Th>
                    <Th>Time</Th>
                    <Th>Applied</Th>
                    <Th>Status</Th>
                    <Th align="right">Actions</Th>
                  </tr>
                </THead>
                <TBody>
                  {items.map((a) => {
                    const p = applicantOf(a)
                    const meta = AMB_STATUS_META[a.status] || { label: a.status, tone: "neutral" as const }
                    return (
                      <Tr key={ambId(a)} className="cursor-pointer" onClick={() => onOpen(ambId(a))}>
                        <Td>
                          <CellStack primary={p.name} secondary={p.email || undefined} />
                        </Td>
                        <Td className="max-w-[200px]">{locationOf(a) || <Empty />}</Td>
                        <Td className="max-w-[280px]">
                          <CausesTags causes={a.causes} max={2} />
                        </Td>
                        <Td className="whitespace-nowrap">{a.hoursPerWeek ? `${a.hoursPerWeek} h/week` : <Empty />}</Td>
                        <Td className="whitespace-nowrap" title={formatDateTime(a.createdAt)}>
                          {relativeTime(a.createdAt)}
                        </Td>
                        <Td>
                          <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                        </Td>
                        <Td align="right">
                          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                            <RowAction href={PP_PROFILE_URL(a.userId)} target="_blank">
                              Profile
                            </RowAction>
                            <RowAction tone="primary" onClick={() => onOpen(ambId(a))}>
                              Review
                            </RowAction>
                          </div>
                        </Td>
                      </Tr>
                    )
                  })}
                </TBody>
              </Table>
            </div>
            <TableFooter>
              <span>
                Showing {items.length} of {total}
              </span>
              <span className="flex items-center gap-2">
                <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>Previous</Button>
                <span>Page {page} of {pages}</span>
                <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setPage((v) => v + 1)}>Next</Button>
              </span>
            </TableFooter>
          </>
        )}
      </Panel>
    </>
  )
}

function CausesTags({ causes, max }: { causes?: string[]; max?: number }) {
  const list = causes || []
  if (!list.length) return <Empty />
  const shown = max ? list.slice(0, max) : list
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((c) => (
        <Tag key={c}>{c}</Tag>
      ))}
      {max && list.length > max && <Tag>+{list.length - max}</Tag>}
    </div>
  )
}

function AmbCard({ a, onOpen }: { a: AmbApplication; onOpen: (id: string) => void }) {
  const p = applicantOf(a)
  const meta = AMB_STATUS_META[a.status] || { label: a.status, tone: "neutral" as const }
  return (
    <li>
      <button type="button" onClick={() => onOpen(ambId(a))} className="block w-full px-4 py-3 text-left hover:bg-slate-50">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-slate-900">{p.name}</span>
          <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
        </div>
        <p className="truncate text-xs text-slate-500">{p.email}</p>
        <p className="mt-1 text-xs text-slate-500">
          {[locationOf(a), a.hoursPerWeek ? `${a.hoursPerWeek} h/week` : "", relativeTime(a.createdAt)].filter(Boolean).join(" · ")}
        </p>
      </button>
    </li>
  )
}

/* -------------------------------- detail --------------------------------- */

const SOCIAL_LABELS: Record<string, string> = { x: "X (Twitter)", instagram: "Instagram", tiktok: "TikTok", linkedin: "LinkedIn" }
const socialLabel = (k: string) => SOCIAL_LABELS[k] || k.charAt(0).toUpperCase() + k.slice(1)
const linkHref = (v: string) => (/^https?:\/\//i.test(v) ? v : v.startsWith("@") ? "" : `https://${v}`)

function AmbassadorDetail({ id, can, onBack }: { id: string; can: Can; onBack: () => void }) {
  const qc = useQueryClient()
  const key = ["pp", "ambassador", id]
  const detail = useQuery({ queryKey: key, queryFn: () => ambApi.get(id), retry: 1 })
  const mayManage = can(AdminPermission.PpAmbassadorsManage)
  const [dialog, setDialog] = useState<null | "approved" | "rejected">(null)
  const [busy, setBusy] = useState(false)

  const decide = async (status: "approved" | "rejected", note: string) => {
    setBusy(true)
    try {
      const res = await ambApi.decide(id, status, note)
      if (res?.application) {
        qc.setQueryData(key, (old: AmbDetailResponse | undefined) => ({ application: res.application, user: res.user ?? old?.user ?? null, profileUrl: res.profileUrl ?? old?.profileUrl }))
      } else await qc.invalidateQueries({ queryKey: key })
      qc.invalidateQueries({ queryKey: ["pp", "ambassadors"] })
      toast.success(status === "approved" ? "Approved — the applicant will be notified" : "Rejected — the applicant will be notified")
      setDialog(null)
    } catch (e: any) {
      toast.error(e?.message || "That didn't work. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  const back = (
    <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m15 6-6 6 6 6" strokeLinecap="round" />
      </svg>
      All applications
    </button>
  )
  if (detail.isPending) {
    return (
      <>
        {back}
        <div className="mb-6 h-8 w-64 animate-pulse rounded bg-slate-200" />
        <CardsSkeleton count={4} />
      </>
    )
  }
  if (detail.isError || !detail.data?.application) {
    const st = detail.error instanceof AdminApiError ? detail.error.status : 0
    return (
      <>
        {back}
        <div className="rounded-xl border border-slate-200 bg-white">
          <ErrorBox
            message={st === 404 || !detail.isError ? "This application doesn't exist or was removed." : (detail.error as any)?.message || "The ambassadors service didn't answer."}
            onRetry={st === 404 ? undefined : () => detail.refetch()}
          />
        </div>
      </>
    )
  }

  const { application: a, user } = detail.data
  const profileUrl = (detail.data as any).profileUrl || PP_PROFILE_URL(a.userId)
  const p = applicantOf(a, user)
  const meta = AMB_STATUS_META[a.status] || { label: a.status, tone: "neutral" as const }
  const socials = Object.entries(a.socialLinks || {}).filter(([, v]) => typeof v === "string" && v.trim())
  const reviewer = typeof a.reviewedBy === "string" ? a.reviewedBy : a.reviewedBy?.name
  const timeline = [...(a.timeline || [])].sort((x, y) => +new Date(y.at) - +new Date(x.at))

  return (
    <>
      {back}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">{p.name}</h1>
            <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
            <Tag tone="success">Ambassador applicant</Tag>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Applied {formatDateTime(a.createdAt)}
            {locationOf(a) ? ` · ${locationOf(a)}` : ""}
          </p>
        </div>
        <a
          href={profileUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#00401C]/25 bg-white px-3.5 py-2 text-sm font-semibold text-[#00401C] shadow-sm hover:bg-[#00401C]/5"
        >
          Open People Power profile
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" strokeLinecap="round" />
          </svg>
        </a>
      </div>

      {a.status !== "pending" && (a.reviewNote || reviewer) && (
        <Callout tone={a.status === "approved" ? "success" : a.status === "rejected" ? "danger" : "neutral"} title={`${meta.label}${reviewer ? ` by ${reviewer}` : ""}${a.reviewedAt ? ` · ${formatDateTime(a.reviewedAt)}` : ""}`}>
          {a.reviewNote || "No note."}
        </Callout>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Section title="Why they want to be an ambassador">
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{a.motivation || "—"}</p>
          </Section>
          <Section title="Experience">
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{a.experience || "None given."}</p>
          </Section>
          <Section title="Answers">
            <dl className="grid gap-4 md:grid-cols-2">
              <KeyValue label="Causes">
                <CausesTags causes={a.causes} />
              </KeyValue>
              <KeyValue label="Languages">{a.languages?.length ? a.languages.join(", ") : "—"}</KeyValue>
              <KeyValue label="Time available">{a.hoursPerWeek ? `${a.hoursPerWeek} hours a week` : "—"}</KeyValue>
              <KeyValue label="Followers (approx.)">{a.followersApprox ? Number(a.followersApprox).toLocaleString() : "—"}</KeyValue>
              <KeyValue label="Occupation">{a.occupation || "—"}</KeyValue>
              <KeyValue label="Organisation">{a.organisation || "—"}</KeyValue>
            </dl>
            <div className="mt-4">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Social accounts</dt>
              {socials.length ? (
                <ul className="mt-1 flex flex-wrap gap-2">
                  {socials.map(([k, v]) => {
                    const href = linkHref(String(v))
                    return (
                      <li key={k} className="rounded-lg border border-slate-200 px-2.5 py-1 text-sm">
                        <span className="text-slate-500">{socialLabel(k)}: </span>
                        {href ? (
                          <a href={href} target="_blank" rel="noreferrer" className="text-[#00401C] hover:underline">{String(v).replace(/^https?:\/\/(www\.)?/, "")}</a>
                        ) : (
                          <span className="text-slate-800">{v}</span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-slate-500">None given.</p>
              )}
            </div>
          </Section>
          <Section title="Timeline">
            {timeline.length === 0 ? (
              <p className="text-sm text-slate-500">No events recorded yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                {timeline.map((t, i) => {
                  const m = AMB_STATUS_META[t.status as AmbStatus]
                  return (
                    <li key={i} className="relative">
                      <span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-400 ring-1 ring-slate-300" />
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill tone={m?.tone || "neutral"} dot={false}>{m?.label || t.status}</StatusPill>
                        <span className="text-xs text-slate-500">{t.by ? `by ${t.by} · ` : ""}{formatDateTime(t.at)}</span>
                      </div>
                      {t.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{t.note}</p>}
                    </li>
                  )
                })}
              </ol>
            )}
          </Section>
        </div>

        <aside className="min-w-0 space-y-5">
          <Section title="Applicant">
            <dl className="space-y-3">
              <KeyValue label="Name">{p.name}</KeyValue>
              <KeyValue label="Email">
                {p.email ? <a href={`mailto:${p.email}`} className="text-[#00401C] hover:underline">{p.email}</a> : "—"}
              </KeyValue>
              <KeyValue label="Phone">{a.phone || user?.phone || "—"}</KeyValue>
              <KeyValue label="Location">{locationOf(a) || "—"}</KeyValue>
              <KeyValue label="Profile">
                <a href={profileUrl} target="_blank" rel="noreferrer" className="break-all text-[#00401C] hover:underline">
                  peoplespower.live/user?page={a.userId}
                </a>
              </KeyValue>
              <KeyValue label="Terms">
                {a.agreedAt ? `${a.termsVersion || "terms"} · agreed ${formatDateTime(a.agreedAt)}` : <span className="text-rose-600">Not agreed</span>}
              </KeyValue>
            </dl>
          </Section>

          {mayManage && (
            <Section title="Decision">
              {a.status === "withdrawn" ? (
                <p className="text-sm text-slate-500">The applicant withdrew this application.</p>
              ) : (
                <div className="grid gap-2">
                  {a.status !== "approved" && (
                    <Button variant="primary" onClick={() => setDialog("approved")}>
                      {a.status === "rejected" ? "Approve after all" : "Approve"}
                    </Button>
                  )}
                  {a.status !== "rejected" && (
                    <Button variant="secondary" className="text-rose-700" onClick={() => setDialog("rejected")}>
                      {a.status === "approved" ? "Revoke (reject)" : "Reject"}
                    </Button>
                  )}
                  <p className="text-[11px] text-slate-400">The applicant is told the decision by email and in-app. Your note stays internal.</p>
                </div>
              )}
            </Section>
          )}
        </aside>
      </div>

      <PpConfirm
        open={dialog === "approved"}
        title={`Approve ${p.name} as an ambassador?`}
        description="They become a People Power ambassador and are told by email and in-app."
        confirmLabel="Approve"
        field={{ label: "Internal note (optional, staff only)", placeholder: "e.g. Strong local organiser; add to the Lagos ambassadors group." }}
        busy={busy}
        onClose={() => setDialog(null)}
        onConfirm={(note) => decide("approved", note)}
      />
      <PpConfirm
        open={dialog === "rejected"}
        title={a.status === "approved" ? `Revoke ${p.name}'s ambassador status?` : `Reject ${p.name}'s application?`}
        description="They are told the decision by email and in-app (your reason isn't sent). They can apply again later."
        confirmLabel={a.status === "approved" ? "Revoke" : "Reject"}
        tone="danger"
        field={{ label: "Reason (internal, staff only)", required: true, placeholder: "e.g. The answers are too short — we couldn't see what you'd do as an ambassador." }}
        busy={busy}
        onClose={() => setDialog(null)}
        onConfirm={(note) => decide("rejected", note)}
      />
    </>
  )
}
