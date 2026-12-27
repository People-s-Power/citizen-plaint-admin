/**
 * People Power requests — the staff queue for paid petition reviews and
 * legal letters. List view lives here; `?page=pp-requests&request=<id>`
 * switches to the detail screen (deep-linkable, sidebar stays put).
 */
import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/router"
import { useQuery } from "@tanstack/react-query"
import {
  Button,
  CellStack,
  Empty,
  EmptyState,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  StatusPill,
  TBody,
  THead,
  Table,
  TableFooter,
  TableSkeleton,
  Tabs,
  Tag,
  Td,
  Th,
  Tr,
} from "@/components/ui/admin-kit"
import { cn } from "@/lib/utils"
import { AdminPermission } from "@/lib/adminPermissions"
import {
  DONE_STATUSES,
  STATUS_META,
  STATUS_ORDER,
  TYPE_LABEL,
  formatDateTime,
  formatRequestAmount,
  formatShort,
  isOverdue,
  memberOf,
  petitionOf,
  ppApi,
  relativeTime,
  requestId,
  type PpListResponse,
  type PpRequest,
  type PpStatus,
} from "@/lib/ppServicesApi"
import { ErrorBox } from "./PpUi"
import PpRequestDetail from "./PpRequestDetail"

type Can = (perm: string | string[]) => boolean

const TYPE_OPTIONS = [
  { value: "", label: "All types" },
  { value: "review", label: "Petition review" },
  { value: "letter", label: "Legal letter" },
]

const DEFAULT_PAGE_SIZE = 20

function useDebounced<T>(value: T, ms = 400) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** Per-status totals. Uses `counts` from the list response when the backend
 *  sends it; otherwise asks for each status' `total` (contract v1 has no
 *  counts endpoint — see pp-services-api-changes.md). */
function useStatusCounts(enabled: boolean, firstPage?: PpListResponse) {
  const server = firstPage?.counts
  const fallback = useQuery({
    queryKey: ["pp", "counts"],
    enabled: enabled && !!firstPage && !server,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const entries = await Promise.all(
        STATUS_ORDER.map(async (status) => {
          try {
            const r = await ppApi.list({ status, page: 1 })
            return [status, r.total] as const
          } catch {
            return [status, undefined] as const
          }
        }),
      )
      return Object.fromEntries(entries) as Partial<Record<PpStatus, number>>
    },
  })
  return (server || fallback.data || {}) as Partial<Record<PpStatus | "all" | "overdue", number>>
}

export default function PpRequests({ can, adminId }: { can: Can; adminId?: string }) {
  const router = useRouter()
  const selected = typeof router.query.request === "string" ? router.query.request : ""

  const open = (id: string) =>
    router.push({ query: { ...router.query, page: "pp-requests", request: id } }, undefined, {
      shallow: true,
    })
  const back = () => {
    const { request: _drop, ...rest } = router.query
    router.push({ query: { ...rest, page: "pp-requests" } }, undefined, { shallow: true })
  }

  if (selected) {
    return <PpRequestDetail id={selected} can={can} adminId={adminId} onBack={back} />
  }
  return <PpRequestList can={can} onOpen={open} />
}

function PpRequestList({ can, onOpen }: { can: Can; onOpen: (id: string) => void }) {
  const [status, setStatus] = useState<"" | PpStatus>("")
  const [type, setType] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [overdueOnly, setOverdueOnly] = useState(false)
  const q = useDebounced(search.trim())
  const mayView = can(AdminPermission.PpRequestsView)

  useEffect(() => setPage(1), [status, type, q])

  const list = useQuery({
    queryKey: ["pp", "requests", { status, type, q, page }],
    queryFn: () => ppApi.list({ status: status || undefined, type: type || undefined, q: q || undefined, page }),
    enabled: mayView,
    placeholderData: (prev) => prev,
    staleTime: 15 * 1000,
    retry: 1,
  })

  // Totals for the tabs come from the unfiltered first page.
  const unfiltered = useQuery({
    queryKey: ["pp", "requests", { status: "", type: "", q: "", page: 1 }],
    queryFn: () => ppApi.list({ page: 1 }),
    enabled: mayView,
    staleTime: 15 * 1000,
    retry: 1,
  })
  const counts = useStatusCounts(mayView, unfiltered.data)

  const items: PpRequest[] = list.data?.items || []
  const now = Date.now()
  const shown = overdueOnly ? items.filter((r) => isOverdue(r, now)) : items
  const overdueHere = items.filter((r) => isOverdue(r, now)).length
  const pageSize = list.data?.limit || (page === 1 && items.length > DEFAULT_PAGE_SIZE ? items.length : DEFAULT_PAGE_SIZE)
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))

  const tabs = useMemo(
    () => [
      { key: "" as const, label: "All", count: counts.all ?? unfiltered.data?.total },
      ...STATUS_ORDER.map((s) => ({ key: s, label: STATUS_META[s].label, count: counts[s] })),
    ],
    [counts, unfiltered.data?.total],
  )

  return (
    <>
      <PageHeader
        title="People Power requests"
        description="Paid petition reviews and legal letters from People Power members. Work the oldest due first — red rows are past their promised turnaround."
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              list.refetch()
              unfiltered.refetch()
            }}
            loading={list.isFetching && !list.isLoading}
          >
            Refresh
          </Button>
        }
      />

      <div className="mb-4 md:hidden">
        <Select
          label="Status"
          value={status}
          onChange={(k) => setStatus(k as any)}
          options={tabs.map((t) => ({
            value: t.key,
            label: typeof t.count === "number" ? `${t.label} (${t.count})` : t.label,
          }))}
          className="w-full [&>select]:w-full"
        />
      </div>
      <Tabs
        tabs={tabs.map((t) => ({ ...t, count: typeof t.count === "number" ? t.count : undefined }))}
        value={status}
        onChange={(k) => setStatus(k as any)}
        className="hidden md:flex"
      />

      <Panel>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/60 px-4 py-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search ref, member name or email…"
            className="w-full md:w-80"
          />
          <Select label="Type" value={type} onChange={setType} options={TYPE_OPTIONS} />
          <button
            type="button"
            aria-pressed={overdueOnly}
            onClick={() => setOverdueOnly((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
              overdueOnly
                ? "border-rose-300 bg-rose-50 text-rose-700"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Overdue only
            {overdueHere > 0 && (
              <span className="rounded-full bg-rose-100 px-1.5 text-[11px] font-semibold text-rose-700">
                {overdueHere}
              </span>
            )}
          </button>
          <span className="text-xs text-slate-400 md:ml-auto">
            {list.isFetching ? "Updating…" : total ? `${total.toLocaleString()} request${total === 1 ? "" : "s"}` : ""}
          </span>
        </div>

        {list.isPending ? (
          <TableSkeleton rows={6} cols={7} />
        ) : list.isError ? (
          <ErrorBox
            message={(list.error as any)?.message || "The requests service didn't answer."}
            onRetry={() => list.refetch()}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 7h16M4 12h10M4 17h7" strokeLinecap="round" />
              </svg>
            }
            title={overdueOnly ? "Nothing overdue here" : q || status || type ? "No requests match" : "No requests yet"}
            description={
              overdueOnly
                ? "Every request on this page is within its turnaround."
                : q || status || type
                  ? "Try another status, type or search term."
                  : "Paid petition reviews and letters from People Power members will appear here."
            }
          />
        ) : (
          <>
            {/* phones: cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {shown.map((r) => (
                <RequestCard key={requestId(r) || r.ref} r={r} now={now} onOpen={onOpen} />
              ))}
            </ul>
            {/* tablets and up: table */}
            <div className="hidden md:block">
              <Table className="[&_td]:px-3 [&_th]:px-3">
                <THead>
                  <tr>
                    <Th>Ref</Th>
                    <Th>Service</Th>
                    <Th>Member</Th>
                    <Th>Petition</Th>
                    <Th>Status</Th>
                    <Th>Assignee</Th>
                    <Th>Due</Th>
                    <Th align="right">Price</Th>
                  </tr>
                </THead>
                <TBody>
                  {shown.map((r) => {
                    const overdue = isOverdue(r, now)
                    const m = memberOf(r)
                    const p = petitionOf(r)
                    const meta = STATUS_META[r.status] || { label: r.status, tone: "neutral" as const }
                    return (
                      <Tr
                        key={requestId(r) || r.ref}
                        onClick={() => onOpen(requestId(r))}
                        className={cn("cursor-pointer", overdue && "bg-rose-50/70 hover:bg-rose-50")}
                      >
                        <Td className={cn(overdue && "border-l-4 border-rose-500")}>
                          <CellStack
                            primary={<span className="font-mono text-[13px]">{r.ref || "—"}</span>}
                            secondary={relativeTime(r.createdAt)}
                          />
                        </Td>
                        <Td>
                          <div className="flex flex-col items-start gap-1">
                            <Tag tone={r.type === "letter" ? "info" : "accent"}>{TYPE_LABEL[r.type] || r.type}</Tag>
                            {r.tier === "urgent" && <Tag tone="danger">Urgent</Tag>}
                          </div>
                        </Td>
                        <Td className="max-w-[200px]">
                          <CellStack primary={m.name} secondary={m.email || undefined} />
                        </Td>
                        <Td className="min-w-[140px] max-w-[200px]">
                          {p.title ? <span className="line-clamp-2 text-slate-700">{p.title}</span> : <Empty />}
                        </Td>
                        <Td>
                          <StatusPill tone={meta.tone} className="normal-case">{meta.label}</StatusPill>
                        </Td>
                        <Td className="min-w-[90px]">{r.assignee?.name || <span className="text-xs text-slate-400">Unassigned</span>}</Td>
                        <Td>
                          <DueCell r={r} overdue={overdue} />
                        </Td>
                        <Td align="right" className="tabular-nums">
                          {formatRequestAmount(r)}
                        </Td>
                      </Tr>
                    )
                  })}
                </TBody>
              </Table>
            </div>
          </>
        )}

        {!list.isPending && !list.isError && total > 0 && (
          <TableFooter>
            <span>
              Page {page} of {pages}
              {overdueOnly && " · showing overdue only"}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </span>
          </TableFooter>
        )}
      </Panel>
    </>
  )
}

function DueCell({ r, overdue }: { r: PpRequest; overdue: boolean }) {
  if (DONE_STATUSES.includes(r.status)) return <span className="text-xs text-slate-400">Done</span>
  if (!r.dueAt) return <span className="whitespace-nowrap text-xs text-slate-400">Set on assign</span>
  return (
    <div className="whitespace-nowrap leading-tight" title={formatDateTime(r.dueAt)}>
      <span className={cn("text-sm", overdue ? "font-semibold text-rose-700" : "text-slate-700")}>
        {overdue ? `Overdue ${relativeTime(r.dueAt).replace(" ago", "")}` : relativeTime(r.dueAt)}
      </span>
      <span className="block text-[11px] text-slate-400">{formatShort(r.dueAt)}</span>
    </div>
  )
}

function RequestCard({ r, now, onOpen }: { r: PpRequest; now: number; onOpen: (id: string) => void }) {
  const overdue = isOverdue(r, now)
  const m = memberOf(r)
  const p = petitionOf(r)
  const meta = STATUS_META[r.status] || { label: r.status, tone: "neutral" as const }
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(requestId(r))}
        className={cn(
          "block w-full px-4 py-3 text-left transition-colors hover:bg-slate-50",
          overdue && "border-l-4 border-rose-500 bg-rose-50/70",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[13px] font-semibold text-slate-900">{r.ref}</span>
          <StatusPill tone={meta.tone} className="normal-case">{meta.label}</StatusPill>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Tag tone={r.type === "letter" ? "info" : "accent"}>{TYPE_LABEL[r.type] || r.type}</Tag>
          {r.tier === "urgent" && <Tag tone="danger">Urgent</Tag>}
          <span className="text-xs tabular-nums text-slate-500">{formatRequestAmount(r)}</span>
        </div>
        <p className="mt-1.5 truncate text-sm font-medium text-slate-800">{m.name}</p>
        {p.title && <p className="truncate text-xs text-slate-500">{p.title}</p>}
        <div className="mt-1.5 flex items-center justify-between text-xs">
          <span className="text-slate-500">{r.assignee?.name || "Unassigned"}</span>
          <span className={cn(overdue ? "font-semibold text-rose-700" : "text-slate-500")}>
            {DONE_STATUSES.includes(r.status)
              ? "Done"
              : r.dueAt
              ? overdue
                ? `Overdue ${relativeTime(r.dueAt).replace(" ago", "")}`
                : `Due ${relativeTime(r.dueAt)}`
              : "No due date"}
          </span>
        </div>
      </button>
    </li>
  )
}
