/**
 * People Power request — detail screen.
 *
 * Left column: the work (petition, intake, attachments, deliverable editor,
 * message thread, timeline). Right column: who/when/money (member,
 * assignment, status actions, payment + refund, internal notes).
 *
 * Every write returns `{ request, user, petition }` per the contract; we
 * drop that straight into the cache, and fall back to a refetch if the
 * backend returns something thinner.
 */
import React, { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Button, Callout, CardsSkeleton, StatusPill, Tag } from "@/components/ui/admin-kit"
import { cn } from "@/lib/utils"
import { adminApi, AdminApiError, type AdminSummary } from "@/lib/adminApi"
import { AdminPermission, can as canWith, expandPermissions } from "@/lib/adminPermissions"
import {
  LOCKED_STATUSES,
  STATUS_META,
  TYPE_LABEL,
  formatDateTime,
  formatRequestAmount,
  gatewayLabel,
  isOverdue,
  memberOf,
  petitionOf,
  ppApi,
  relativeTime,
  type PpDetailResponse,
  type PpRequest,
} from "@/lib/ppServicesApi"
import { ErrorBox, Field, KeyValue, PpConfirm, Section, ppInput } from "./PpUi"
import { LetterEditor, ReviewEditor } from "./PpDeliverables"

type Can = (perm: string | string[]) => boolean

export default function PpRequestDetail({
  id,
  can,
  adminId,
  onBack,
}: {
  id: string
  can: Can
  adminId?: string
  onBack: () => void
}) {
  const qc = useQueryClient()
  const key = ["pp", "request", id]
  const detail = useQuery({
    queryKey: key,
    queryFn: () => ppApi.get(id),
    enabled: can(AdminPermission.PpRequestsView),
    retry: 1,
  })

  const mayAssign = can(AdminPermission.PpRequestsAssign)
  const mayDeliver = can(AdminPermission.PpRequestsDeliver)
  const [busy, setBusy] = useState<string | null>(null)

  /** Run a write, update the cache, toast the outcome. */
  const run = async (label: string, fn: () => Promise<PpDetailResponse | any>, done?: string) => {
    setBusy(label)
    try {
      const res = await fn()
      if (res?.request) {
        qc.setQueryData(key, (old: PpDetailResponse | undefined) => ({
          request: res.request,
          user: res.user ?? old?.user ?? null,
          petition: res.petition ?? old?.petition ?? null,
        }))
      } else {
        await qc.invalidateQueries({ queryKey: key })
      }
      qc.invalidateQueries({ queryKey: ["pp", "requests"] })
      qc.invalidateQueries({ queryKey: ["pp", "counts"] })
      if (done) toast.success(done)
      return true
    } catch (e: any) {
      toast.error(e?.message || "That didn't work. Please try again.")
      return false
    } finally {
      setBusy(null)
    }
  }

  const back = (
    <button
      type="button"
      onClick={onBack}
      className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m15 6-6 6 6 6" strokeLinecap="round" />
      </svg>
      All requests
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
  if (detail.isError || !detail.data?.request) {
    const status = detail.error instanceof AdminApiError ? detail.error.status : 0
    return (
      <>
        {back}
        <div className="rounded-xl border border-slate-200 bg-white">
          <ErrorBox
            message={
              status === 404
                ? "This request doesn't exist or was removed."
                : (detail.error as any)?.message || "The requests service didn't answer."
            }
            onRetry={status === 404 ? undefined : () => detail.refetch()}
          />
        </div>
      </>
    )
  }

  const { request: r, user, petition: rawPetition } = detail.data
  const m = memberOf(r, user)
  const p = petitionOf(r, rawPetition)
  const meta = STATUS_META[r.status] || { label: r.status, tone: "neutral" as const }
  const overdue = isOverdue(r)
  const locked = LOCKED_STATUSES.includes(r.status)

  return (
    <>
      {back}
      {/* header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-[22px] font-semibold tracking-tight text-slate-900">{r.ref}</h1>
            <StatusPill tone={meta.tone} className="normal-case">{meta.label}</StatusPill>
            <Tag tone={r.type === "letter" ? "info" : "accent"}>{TYPE_LABEL[r.type] || r.type}</Tag>
            {r.tier === "urgent" ? <Tag tone="danger">Urgent</Tag> : <Tag>Standard</Tag>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {m.name} · opened {formatDateTime(r.createdAt)}
            {typeof r.revisionsUsed === "number" && r.type === "review" ? ` · revisions used ${r.revisionsUsed}/1` : ""}
          </p>
        </div>
        <DueBadge r={r} overdue={overdue} />
      </div>

      {overdue && (
        <Callout tone="danger" title="Past the promised turnaround">
          This {r.tier} {TYPE_LABEL[r.type]?.toLowerCase()} was due {formatDateTime(r.dueAt)} ({relativeTime(r.dueAt)}).
          Deliver now or message the member with a new time.
        </Callout>
      )}
      {r.status === "awaiting_payment" && (
        <Callout tone="neutral" title="Not paid yet">
          The member hasn&apos;t paid, so there&apos;s nothing to work on. It moves to the queue once payment clears.
        </Callout>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ------------------------------ main ------------------------------ */}
        <div className="min-w-0 space-y-5">
          <PetitionSection p={p} />
          <IntakeSection r={r} />
          <AttachmentsSection r={r} />

          {r.type === "review" ? (
            <ReviewEditor
              request={r}
              petition={{ title: p.title, aim: p.aim, body: p.body }}
              canDeliver={mayDeliver}
              locked={locked || r.status === "delivered"}
              busy={busy === "review"}
              onDeliver={(payload) => run("review", () => ppApi.deliverReview(id, payload), "Review delivered to the member")}
            />
          ) : (
            <LetterEditor
              request={r}
              memberName={m.name}
              memberEmail={m.email}
              canDeliver={mayDeliver}
              locked={locked}
              busy={busy === "letter" ? "save" : busy === "send" ? "send" : null}
              onSave={(payload) => run("letter", () => ppApi.saveLetter(id, payload), "Draft sent to the member for approval")}
              onSend={() => run("send", () => ppApi.sendLetter(id), "Letter sent")}
            />
          )}

          <MessagesSection
            r={r}
            memberName={m.name}
            canSend={mayDeliver && !["refunded", "cancelled"].includes(r.status)}
            busy={busy === "message"}
            onSend={(text) => run("message", () => ppApi.message(id, text), "Message sent to the member")}
          />
          <TimelineSection r={r} />
        </div>

        {/* ----------------------------- sidebar ---------------------------- */}
        <aside className="min-w-0 space-y-5">
          <MemberSection m={m} r={r} />
          <AssignSection
            r={r}
            mayAssign={mayAssign}
            locked={locked || ["sent", "delivered"].includes(r.status)}
            selfAdminId={adminId}
            busy={busy === "assign"}
            onAssign={(aid, name) => run("assign", () => ppApi.assign(id, aid), `Assigned to ${name}`)}
          />
          <StatusSection
            r={r}
            mayAct={mayDeliver}
            busy={busy}
            onStatus={(status, note) =>
              run(
                `status:${status}`,
                () => ppApi.setStatus(id, status, note),
                status === "needs_info" ? "Asked the member for more information" : status === "closed" ? "Request closed" : "Marked in progress",
              )
            }
          />
          <PaymentSection
            r={r}
            memberName={m.name}
            mayRefund={mayDeliver}
            busy={busy === "refund"}
            onRefund={(reason) => run("refund", () => ppApi.refund(id, reason), "Refund started")}
          />
          <NotesSection
            r={r}
            canAdd={mayDeliver || mayAssign}
            busy={busy === "note"}
            onAdd={(text) => run("note", () => ppApi.note(id, text), "Note added")}
          />
        </aside>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------------ */

function DueBadge({ r, overdue }: { r: PpRequest; overdue: boolean }) {
  if (!r.dueAt) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-right">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Due</p>
        <p className="text-sm text-slate-500">Set when assigned</p>
      </div>
    )
  }
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2 text-right",
        overdue ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white",
      )}
    >
      <p className={cn("text-[11px] font-semibold uppercase tracking-wider", overdue ? "text-rose-600" : "text-slate-400")}>
        {overdue ? "Overdue" : "Due"}
      </p>
      <p className={cn("text-sm font-semibold", overdue ? "text-rose-700" : "text-slate-800")}>
        {formatDateTime(r.dueAt)}
      </p>
      <p className={cn("text-[11px]", overdue ? "text-rose-600" : "text-slate-400")}>{relativeTime(r.dueAt)}</p>
    </div>
  )
}

function PetitionSection({ p }: { p: ReturnType<typeof petitionOf> }) {
  return (
    <Section
      title="Petition"
      actions={
        p.url ? (
          <a
            href={p.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#00401C] hover:underline"
          >
            Open on peoplespower.live
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" strokeLinecap="round" />
            </svg>
          </a>
        ) : undefined
      }
    >
      {p.title ? (
        <div className="space-y-2">
          <p className="text-base font-semibold text-slate-900">{p.title}</p>
          {p.target && <p className="text-xs text-slate-500">Target: {p.target}</p>}
          {p.aim && <p className="text-sm text-slate-700"><span className="font-semibold">Aim: </span>{p.aim}</p>}
          {p.body && <p className="line-clamp-4 whitespace-pre-line text-sm text-slate-600">{p.body}</p>}
        </div>
      ) : (
        <p className="text-sm text-slate-500">No petition linked to this request.</p>
      )}
    </Section>
  )
}

function IntakeSection({ r }: { r: PpRequest }) {
  const i = r.intake || {}
  if (r.type === "review") {
    return (
      <Section title="What the member asked for">
        {i.note ? (
          <p className="whitespace-pre-line text-sm text-slate-700">{i.note}</p>
        ) : (
          <p className="text-sm text-slate-500">No note — review the petition as a whole.</p>
        )}
      </Section>
    )
  }
  return (
    <Section title="Letter intake">
      <dl className="grid gap-4 md:grid-cols-2">
        <KeyValue label="Recipient">{i.recipientName || "—"}</KeyValue>
        <KeyValue label="Recipient email">{i.recipientEmail || "—"}</KeyValue>
        <KeyValue label="Recipient address">
          <span className="whitespace-pre-line">{i.recipientAddress || "—"}</span>
        </KeyValue>
        <KeyValue label="Deadline for reply">{i.deadline ? formatDateTime(i.deadline) : "—"}</KeyValue>
      </dl>
      <dl className="mt-4 space-y-4">
        <KeyValue label="Demand">
          <span className="whitespace-pre-line">{i.demand || "—"}</span>
        </KeyValue>
        <KeyValue label="Facts">
          <span className="whitespace-pre-line">{i.facts || "—"}</span>
        </KeyValue>
      </dl>
      {r.consent && (
        <p className="mt-4 text-[11px] text-slate-400">
          Consent {r.consent.textVersion ? `v${r.consent.textVersion} ` : ""}accepted {formatDateTime(r.consent.acceptedAt)}
          {r.consent.letterAuthorisation ? " · authorised People Power to send on their behalf" : ""}
        </p>
      )}
    </Section>
  )
}

function fileSize(bytes?: number) {
  if (!bytes) return ""
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function AttachmentsSection({ r }: { r: PpRequest }) {
  const files = r.attachments || []
  return (
    <Section title={`Attachments (${files.length})`}>
      {files.length === 0 ? (
        <p className="text-sm text-slate-500">The member didn&apos;t attach any files.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {files.map((f, i) => {
            const href = f.signedUrl || f.url
            return (
              <li key={i} className="flex items-center gap-3 px-3 py-2.5">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold uppercase text-slate-500">
                  {(f.mime?.split("/")[1] || f.name.split(".").pop() || "file").slice(0, 4)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">{f.name}</span>
                  <span className="block text-[11px] text-slate-400">{fileSize(f.bytes)}</span>
                </span>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[#00401C] hover:underline"
                  >
                    Open
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">No link</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {files.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-400">Links are private and expire — reload the page if one stops working.</p>
      )}
    </Section>
  )
}

function MessagesSection({
  r,
  memberName,
  canSend,
  busy,
  onSend,
}: {
  r: PpRequest
  memberName: string
  canSend: boolean
  busy: boolean
  onSend: (text: string) => Promise<boolean>
}) {
  const msgs = [...(r.messages || [])].sort((a, b) => +new Date(a.at) - +new Date(b.at))
  const [text, setText] = useState("")
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => endRef.current?.scrollIntoView({ block: "nearest" }), [msgs.length])
  return (
    <Section title="Messages with the member" bodyClassName="p-0">
      <div className="max-h-[420px] space-y-3 overflow-y-auto px-4 py-4">
        {msgs.length === 0 ? (
          <p className="text-sm text-slate-500">No messages yet.</p>
        ) : (
          msgs.map((msg, i) => {
            const staff = msg.from === "staff"
            return (
              <div key={i} className={cn("flex", staff ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm",
                    staff ? "rounded-br-md bg-[#00401C] text-white" : "rounded-bl-md bg-slate-100 text-slate-800",
                  )}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                  {!!msg.attachments?.length && (
                    <ul className="mt-1.5 space-y-0.5">
                      {msg.attachments.map((a, j) => (
                        <li key={j}>
                          <a
                            href={a.signedUrl || a.url}
                            target="_blank"
                            rel="noreferrer"
                            className={cn("text-xs underline", staff ? "text-white/90" : "text-[#00401C]")}
                          >
                            {a.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className={cn("mt-1 text-[10px]", staff ? "text-white/60" : "text-slate-400")}>
                    {staff ? msg.by || "Staff" : memberName} · {formatDateTime(msg.at)}
                  </p>
                </div>
              </div>
            )
          })
        )}
        <div ref={endRef} />
      </div>
      {canSend && (
        <div className="border-t border-slate-200 px-4 py-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            placeholder={`Message ${memberName}… (they get it in-app, by email and by SMS if opted in)`}
            className={ppInput}
          />
          <div className="mt-2 flex justify-end">
            <Button
              variant="primary"
              size="sm"
              disabled={!text.trim()}
              loading={busy}
              onClick={async () => {
                if (await onSend(text.trim())) setText("")
              }}
            >
              Send message
            </Button>
          </div>
        </div>
      )}
    </Section>
  )
}

function TimelineSection({ r }: { r: PpRequest }) {
  const items = [...(r.timeline || [])].sort((a, b) => +new Date(b.at) - +new Date(a.at))
  return (
    <Section title="Timeline">
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">No events recorded yet.</p>
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-5">
          {items.map((t, i) => {
            const meta = STATUS_META[t.status as keyof typeof STATUS_META]
            return (
              <li key={i} className="relative">
                <span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-400 ring-1 ring-slate-300" />
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={meta?.tone || "neutral"} dot={false} className="normal-case">
                    {meta?.label || String(t.status).replace(/_/g, " ")}
                  </StatusPill>
                  <span className="text-xs text-slate-500">
                    by {t.by} · {formatDateTime(t.at)}
                  </span>
                </div>
                {t.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{t.note}</p>}
              </li>
            )
          })}
        </ol>
      )}
    </Section>
  )
}

function MemberSection({ m, r }: { m: ReturnType<typeof memberOf>; r: PpRequest }) {
  return (
    <Section title="Member">
      <dl className="space-y-3">
        <KeyValue label="Name">{m.name}</KeyValue>
        <KeyValue label="Email">
          {m.email ? (
            <a href={`mailto:${m.email}`} className="text-[#00401C] hover:underline">
              {m.email}
            </a>
          ) : (
            "—"
          )}
        </KeyValue>
        {m.phone && <KeyValue label="SMS phone">{m.phone}</KeyValue>}
        <KeyValue label="User id">
          <span className="font-mono text-xs text-slate-500">{r.userId || "—"}</span>
        </KeyValue>
      </dl>
    </Section>
  )
}

function AssignSection({
  r,
  mayAssign,
  locked,
  selfAdminId,
  busy,
  onAssign,
}: {
  r: PpRequest
  mayAssign: boolean
  locked: boolean
  selfAdminId?: string
  busy: boolean
  onAssign: (adminId: string, name: string) => void
}) {
  const admins = useQuery({
    queryKey: ["admin", "admins", "active"],
    queryFn: () => adminApi.listAdmins({ status: "active", limit: 100 }),
    enabled: mayAssign && !locked,
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const [choice, setChoice] = useState("")
  useEffect(() => setChoice(""), [r.assignee?.adminId])

  const options = useMemo(() => {
    const list: AdminSummary[] = admins.data?.admins || []
    const canWork = (a: AdminSummary) =>
      a.isSuperAdmin || canWith(expandPermissions(a.permissions || []), AdminPermission.PpRequestsDeliver)
    return [...list]
      .filter((a) => a.status !== "suspended")
      .sort((a, b) => Number(canWork(b)) - Number(canWork(a)) || (a.name || a.email).localeCompare(b.name || b.email))
      .map((a) => ({ id: a.id, name: a.name || a.email, email: a.email, canWork: canWork(a) }))
  }, [admins.data])

  const forbidden = admins.error instanceof AdminApiError && admins.error.status === 403
  const picked = options.find((o) => o.id === choice)

  return (
    <Section title="Assignment">
      <dl className="space-y-3">
        <KeyValue label="Assigned to">
          {r.assignee?.name || <span className="text-slate-400">Nobody yet</span>}
        </KeyValue>
      </dl>
      {mayAssign && !locked && (
        <div className="mt-4 space-y-2">
          {admins.isPending ? (
            <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
          ) : admins.isError ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                {forbidden
                  ? "You can't see the staff list (needs “View admins”)."
                  : "Couldn't load the staff list."}
              </p>
              {selfAdminId && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  disabled={r.assignee?.adminId === selfAdminId}
                  onClick={() => onAssign(selfAdminId, "you")}
                >
                  Assign to me
                </Button>
              )}
              {!forbidden && (
                <Button size="sm" variant="ghost" onClick={() => admins.refetch()}>
                  Retry
                </Button>
              )}
            </div>
          ) : (
            <>
              <Field label={r.assignee ? "Reassign to" : "Assign to"}>
                <select value={choice} onChange={(e) => setChoice(e.target.value)} className={ppInput}>
                  <option value="">Choose a staff member…</option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id} disabled={o.id === r.assignee?.adminId}>
                      {o.name}
                      {o.id === selfAdminId ? " (you)" : ""}
                      {!o.canWork ? " — no PP access" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              {picked && !picked.canWork && (
                <p className="text-[11px] text-rose-600">
                  {picked.name} doesn&apos;t have “Work on requests”, so they won&apos;t be able to deliver.
                </p>
              )}
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                disabled={!picked}
                loading={busy}
                onClick={() => picked && onAssign(picked.id, picked.name)}
              >
                {r.assignee ? "Reassign" : "Assign"}
              </Button>
              {!r.dueAt && <p className="text-[11px] text-slate-400">Assigning sets the due time from the paid time + turnaround.</p>}
            </>
          )}
        </div>
      )}
    </Section>
  )
}

function StatusSection({
  r,
  mayAct,
  busy,
  onStatus,
}: {
  r: PpRequest
  mayAct: boolean
  busy: string | null
  onStatus: (status: "in_progress" | "needs_info" | "closed", note?: string) => Promise<boolean>
}) {
  const [dialog, setDialog] = useState<null | "needs_info" | "closed">(null)
  if (!mayAct) return null
  const terminal = ["closed", "refunded", "cancelled", "awaiting_payment"].includes(r.status)
  return (
    <Section title="Status">
      {terminal ? (
        <p className="text-sm text-slate-500">No status changes — this request is {STATUS_META[r.status]?.label.toLowerCase()}.</p>
      ) : (
        <div className="grid gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={r.status === "in_progress"}
            loading={busy === "status:in_progress"}
            onClick={() => onStatus("in_progress")}
          >
            Mark in progress
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setDialog("needs_info")}>
            Ask member for info
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDialog("closed")}>
            Close request
          </Button>
        </div>
      )}
      <PpConfirm
        open={dialog === "needs_info"}
        title="Ask the member for more information"
        description="The request moves to “Needs info” and the member gets your message. It moves back to in progress when they reply."
        confirmLabel="Send & mark needs info"
        field={{ label: "Message to the member", required: true, placeholder: "e.g. Please upload the letter you received from the council." }}
        busy={busy === "status:needs_info"}
        onClose={() => setDialog(null)}
        onConfirm={async (text) => {
          if (await onStatus("needs_info", text)) setDialog(null)
        }}
      />
      <PpConfirm
        open={dialog === "closed"}
        title="Close this request?"
        description="Closing ends the work without a refund. Use Refund instead if the member should get their money back."
        confirmLabel="Close request"
        field={{ label: "Note (optional, shown in the timeline)" }}
        busy={busy === "status:closed"}
        onClose={() => setDialog(null)}
        onConfirm={async (text) => {
          if (await onStatus("closed", text || undefined)) setDialog(null)
        }}
      />
    </Section>
  )
}

function PaymentSection({
  r,
  memberName,
  mayRefund,
  busy,
  onRefund,
}: {
  r: PpRequest
  memberName: string
  mayRefund: boolean
  busy: boolean
  onRefund: (reason: string) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const pay = r.payment || {}
  const refundable = pay.status === "paid" && !["refunded", "cancelled", "awaiting_payment"].includes(r.status)
  const method = gatewayLabel(pay.method)
  const amount = formatRequestAmount(r)
  const cur = String(r.currency || "NGN").toUpperCase()
  return (
    <Section title="Payment">
      <dl className="grid grid-cols-2 gap-3">
        <KeyValue label="Price">
          {amount}
          {amount !== "—" && <span className="ml-1 text-[11px] font-semibold text-slate-400">{cur}</span>}
        </KeyValue>
        <KeyValue label="Status">
          <span className="capitalize">{pay.status || "—"}</span>
        </KeyValue>
        <KeyValue label="Method">{method}</KeyValue>
        <KeyValue label="Paid">{pay.paidAt ? formatDateTime(pay.paidAt) : "—"}</KeyValue>
      </dl>
      {(pay.reference || pay.sessionId) && (
        <p className="mt-3 break-all font-mono text-[11px] text-slate-400">
          {pay.method === "stripe" ? "Stripe session" : "Ref"} {pay.sessionId || pay.reference}
        </p>
      )}
      {mayRefund && refundable && (
        <Button variant="ghost" size="sm" className="mt-3 w-full text-rose-700 hover:bg-rose-50" onClick={() => setOpen(true)}>
          Refund…
        </Button>
      )}
      <PpConfirm
        open={open}
        title={`Refund ${amount} to ${memberName}?`}
        description={
          pay.method === "wallet"
            ? "The full amount goes back to the member's wallet. The request is marked refunded and work stops. This can't be undone."
            : `The full amount is refunded through ${pay.method === "stripe" ? "Stripe" : "Paystack"} to the card or account they paid with. The request is marked refunded and work stops. This can't be undone.`
        }
        confirmLabel="Refund"
        tone="danger"
        field={{ label: "Reason (the member sees this)", required: true, placeholder: "e.g. We can't take on this letter — we can't reach the recipient by email." }}
        busy={busy}
        onClose={() => setOpen(false)}
        onConfirm={async (reason) => {
          if (await onRefund(reason)) setOpen(false)
        }}
      />
    </Section>
  )
}

function NotesSection({
  r,
  canAdd,
  busy,
  onAdd,
}: {
  r: PpRequest
  canAdd: boolean
  busy: boolean
  onAdd: (text: string) => Promise<boolean>
}) {
  const notes = [...(r.internalNotes || [])].sort((a, b) => +new Date(b.at) - +new Date(a.at))
  const [text, setText] = useState("")
  return (
    <Section title="Internal notes" actions={<span className="text-[11px] text-slate-400">Staff only</span>}>
      {canAdd && (
        <div className="mb-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            placeholder="Add a note for the team (never shown to the member)"
            className={ppInput}
          />
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              disabled={!text.trim()}
              loading={busy}
              onClick={async () => {
                if (await onAdd(text.trim())) setText("")
              }}
            >
              Add note
            </Button>
          </div>
        </div>
      )}
      {notes.length === 0 ? (
        <p className="text-sm text-slate-500">No notes yet.</p>
      ) : (
        <ul className="space-y-3">
          {notes.map((n, i) => (
            <li key={i} className="rounded-lg bg-amber-50/60 px-3 py-2 ring-1 ring-inset ring-amber-100">
              <p className="whitespace-pre-line text-sm text-slate-800">{n.text}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                {n.by} · {formatDateTime(n.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
