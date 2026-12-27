/**
 * Deliverable editors for a People Power request:
 *  - ReviewEditor: checklist + notes + suggested edits (title / aim / body)
 *  - LetterEditor: subject / body / recipient, with the required disclaimer
 *    line locked to the end of the body, and "Send letter" gated on the
 *    member's approval.
 */
import React, { useEffect, useMemo, useState } from "react"
import { Button, Callout, StatusPill } from "@/components/ui/admin-kit"
import { cn } from "@/lib/utils"
import {
  DEFAULT_REVIEW_CHECKLIST,
  formatDateTime,
  letterDisclaimer,
  stripDisclaimer,
  withDisclaimer,
  type PpChecklistItem,
  type PpRequest,
  type PpSuggestedEdits,
} from "@/lib/ppServicesApi"
import { Field, PpConfirm, Section, ppInput } from "./PpUi"

/* ------------------------------------------------------------------------ */
/* Review                                                                     */
/* ------------------------------------------------------------------------ */

type Row = { item: string; ok: boolean | null; note: string; custom?: boolean }
type EditKey = keyof PpSuggestedEdits

const EDIT_FIELDS: { key: EditKey; label: string; rows: number }[] = [
  { key: "title", label: "Title", rows: 2 },
  { key: "aim", label: "Aim", rows: 3 },
  { key: "body", label: "Body", rows: 9 },
]

export function ReviewEditor({
  request,
  petition,
  canDeliver,
  locked,
  busy,
  onDeliver,
}: {
  request: PpRequest
  petition: { title: string; aim: string; body: string }
  canDeliver: boolean
  locked: boolean
  busy: boolean
  onDeliver: (payload: { checklist: PpChecklistItem[]; notes: string; suggestedEdits: PpSuggestedEdits }) => void
}) {
  const saved = request.deliverable
  const initialRows = (): Row[] => {
    if (saved?.checklist?.length) {
      return saved.checklist.map((c) => ({
        item: c.item,
        ok: typeof c.ok === "boolean" ? c.ok : null,
        note: c.note || "",
        custom: !DEFAULT_REVIEW_CHECKLIST.includes(c.item),
      }))
    }
    return DEFAULT_REVIEW_CHECKLIST.map((item) => ({ item, ok: null, note: "" }))
  }
  const current: Record<EditKey, string> = { title: petition.title, aim: petition.aim, body: petition.body }
  const initialEdits = (): Record<EditKey, { on: boolean; text: string }> => {
    const s = saved?.suggestedEdits || {}
    return {
      title: { on: s.title !== undefined, text: s.title ?? current.title },
      aim: { on: s.aim !== undefined, text: s.aim ?? current.aim },
      body: { on: s.body !== undefined, text: s.body ?? current.body },
    }
  }

  const [rows, setRows] = useState<Row[]>(initialRows)
  const [notes, setNotes] = useState(saved?.notes || "")
  const [edits, setEdits] = useState(initialEdits)
  const [confirm, setConfirm] = useState(false)
  const reqKey = `${request._id || request.id}:${saved?.deliveredAt || ""}`

  // Re-seed when another request is opened or the saved deliverable changes.
  useEffect(() => {
    setRows(initialRows())
    setNotes(saved?.notes || "")
    setEdits(initialEdits())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqKey, petition.title, petition.aim, petition.body])

  const readOnly = !canDeliver || locked
  const undecided = rows.filter((r) => r.ok === null || !r.item.trim()).length
  const changedEdits = EDIT_FIELDS.filter(
    (f) => edits[f.key].on && edits[f.key].text.trim() && edits[f.key].text !== current[f.key],
  )
  const unchangedOn = EDIT_FIELDS.filter((f) => edits[f.key].on && edits[f.key].text === current[f.key])
  const problems = rows.filter((r) => r.ok === false).length

  const payload = () => ({
    checklist: rows
      .filter((r) => r.item.trim())
      .map((r) => ({ item: r.item.trim(), ok: r.ok === true, ...(r.note.trim() ? { note: r.note.trim() } : {}) })),
    notes: notes.trim(),
    suggestedEdits: Object.fromEntries(changedEdits.map((f) => [f.key, edits[f.key].text])) as PpSuggestedEdits,
  })

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  return (
    <Section
      title="Review"
      actions={
        saved?.deliveredAt ? (
          <StatusPill className="normal-case" tone="accent">Delivered {formatDateTime(saved.deliveredAt)}</StatusPill>
        ) : (
          <StatusPill className="normal-case" tone="neutral">Not delivered yet</StatusPill>
        )
      }
    >
      {request.memberResponse?.action === "request_revision" && (
        <Callout tone="accent" title="Member asked for a revision">
          {request.memberResponse.note || "No note given."} · {formatDateTime(request.memberResponse.at)}
        </Callout>
      )}

      {/* checklist */}
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Checklist</h3>
        <span className="text-xs text-slate-400">
          {rows.length - undecided}/{rows.length} checked{problems ? ` · ${problems} need work` : ""}
        </span>
      </div>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {rows.map((r, i) => (
          <li key={i} className="grid gap-2 px-3 py-2.5 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
            <div className="min-w-0 space-y-1.5">
              {r.custom && !readOnly ? (
                <input
                  value={r.item}
                  onChange={(e) => setRow(i, { item: e.target.value })}
                  placeholder="Checklist item"
                  className={cn(ppInput, "py-1.5")}
                />
              ) : (
                <p className="text-sm font-medium text-slate-800">{r.item}</p>
              )}
              <input
                value={r.note}
                onChange={(e) => setRow(i, { note: e.target.value })}
                disabled={readOnly}
                placeholder={r.ok === false ? "What should the member fix?" : "Note (optional)"}
                className={cn(ppInput, "py-1.5 text-xs")}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label={`${r.item} result`}>
                <button
                  type="button"
                  disabled={readOnly}
                  aria-pressed={r.ok === true}
                  onClick={() => setRow(i, { ok: true })}
                  className={cn(
                    "px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed",
                    r.ok === true ? "bg-emerald-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  OK
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  aria-pressed={r.ok === false}
                  onClick={() => setRow(i, { ok: false })}
                  className={cn(
                    "border-l border-slate-300 px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed",
                    r.ok === false ? "bg-rose-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  Needs work
                </button>
              </div>
              {r.custom && !readOnly && (
                <button
                  type="button"
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                  aria-label="Remove item"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!readOnly && (
        <button
          type="button"
          onClick={() => setRows((rs) => [...rs, { item: "", ok: null, note: "", custom: true }])}
          className="mt-2 text-xs font-semibold text-[#00401C] hover:underline"
        >
          + Add checklist item
        </button>
      )}

      {/* notes */}
      <Field label="Notes to the member" className="mt-5">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={readOnly}
          rows={4}
          placeholder="Summary of the review: what works, what to change and why."
          className={ppInput}
        />
      </Field>

      {/* suggested edits */}
      <div className="mt-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Suggested edits</h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Tick a field to suggest new wording. The member can accept your edits in one tap; only ticked, changed fields
          are sent.
        </p>
        <div className="mt-2 space-y-3">
          {EDIT_FIELDS.map((f) => {
            const e = edits[f.key]
            const changed = e.on && e.text !== current[f.key]
            return (
              <div key={f.key} className="rounded-lg border border-slate-200 p-3">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={e.on}
                    disabled={readOnly}
                    onChange={(ev) => setEdits((s) => ({ ...s, [f.key]: { ...s[f.key], on: ev.target.checked } }))}
                    className="h-4 w-4 rounded border-slate-300 accent-[#00401C]"
                  />
                  Suggest a new {f.label.toLowerCase()}
                  {changed && <span className="ml-auto text-[11px] font-semibold text-emerald-700">Changed</span>}
                </label>
                {e.on ? (
                  <>
                    <textarea
                      value={e.text}
                      disabled={readOnly}
                      onChange={(ev) => setEdits((s) => ({ ...s, [f.key]: { ...s[f.key], text: ev.target.value } }))}
                      rows={f.rows}
                      className={cn(ppInput, "mt-2")}
                    />
                    {changed && !readOnly && (
                      <button
                        type="button"
                        onClick={() => setEdits((s) => ({ ...s, [f.key]: { ...s[f.key], text: current[f.key] } }))}
                        className="mt-1 text-[11px] font-semibold text-slate-500 hover:underline"
                      >
                        Reset to the petition&apos;s current {f.label.toLowerCase()}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs text-slate-500">
                    {current[f.key] ? `Current: ${current[f.key]}` : "The petition has no text for this field."}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {canDeliver && !locked && (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
          {(undecided > 0 || unchangedOn.length > 0) && (
            <span className="text-xs text-slate-500">
              {undecided > 0 ? `Mark every checklist item OK or Needs work (${undecided} left).` : ""}
              {unchangedOn.length > 0 ? ` ${unchangedOn.map((f) => f.label).join(", ")} ticked but unchanged — won't be sent.` : ""}
            </span>
          )}
          <Button variant="primary" disabled={undecided > 0 || !notes.trim()} onClick={() => setConfirm(true)}>
            {saved?.deliveredAt ? "Update review" : "Deliver review"}
          </Button>
        </div>
      )}
      {!canDeliver && (
        <p className="mt-4 text-xs text-slate-400">You can read this review. Delivering needs “Work on requests”.</p>
      )}

      <PpConfirm
        open={confirm}
        title={saved?.deliveredAt ? "Update the review?" : "Deliver the review to the member?"}
        description="The member is notified and can accept your suggested edits or ask for one revision."
        confirmLabel={saved?.deliveredAt ? "Update review" : "Deliver review"}
        busy={busy}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          onDeliver(payload())
          setConfirm(false)
        }}
      >
        <ul className="space-y-1 text-sm text-slate-600">
          <li>
            Checklist: {rows.length - problems} OK, {problems} need work
          </li>
          <li>
            Suggested edits: {changedEdits.length ? changedEdits.map((f) => f.label).join(", ") : "none"}
          </li>
        </ul>
      </PpConfirm>
    </Section>
  )
}

/* ------------------------------------------------------------------------ */
/* Letter                                                                     */
/* ------------------------------------------------------------------------ */

const STAFF_MAILBOX = "mail@peoplespower.live"

function letterTemplate(r: PpRequest, memberName: string) {
  const to = r.intake?.recipientName?.trim()
  return `Dear ${to || "Sir/Madam"},\n\n\n\nYours faithfully,\nPeople Power\nOn behalf of ${memberName}`
}

export function LetterEditor({
  request,
  memberName,
  memberEmail,
  canDeliver,
  locked,
  busy,
  onSave,
  onSend,
}: {
  request: PpRequest
  memberName: string
  memberEmail: string
  canDeliver: boolean
  locked: boolean
  busy: "save" | "send" | null
  onSave: (payload: { subject: string; body: string; recipientEmail: string }) => void
  onSend: () => void
}) {
  const saved = request.deliverable?.letter
  const seed = () => ({
    subject: saved?.subject || "",
    body: saved?.body ? stripDisclaimer(saved.body, memberName) : letterTemplate(request, memberName),
    recipientEmail: saved?.recipientEmail || request.intake?.recipientEmail || "",
  })
  const [form, setForm] = useState(seed)
  const [confirm, setConfirm] = useState<"save" | "send" | null>(null)
  const savedKey = `${request._id || request.id}:${saved?.subject}:${saved?.body}:${saved?.recipientEmail}:${saved?.approvedAt}:${saved?.sentAt}`
  useEffect(() => {
    setForm(seed())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, memberName])

  const disclaimer = letterDisclaimer(memberName)
  const sent = Boolean(saved?.sentAt)
  const approved = Boolean(saved?.approvedAt)
  const dirty = useMemo(() => {
    if (!saved) return true
    const s = seed()
    return s.subject !== form.subject || s.body !== form.body || s.recipientEmail !== form.recipientEmail
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, saved, memberName])

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.recipientEmail.trim())
  const bodyOk = form.body.trim().length > 20
  const readOnly = !canDeliver || locked || sent
  const canSave = !readOnly && dirty && emailOk && form.subject.trim() && bodyOk
  const canSend = canDeliver && !locked && !sent && approved && !dirty
  const changesRequested = request.memberResponse?.action === "request_letter_changes"

  let state: { tone: "neutral" | "warning" | "success" | "accent" | "info"; label: string }
  if (sent) state = { tone: "success", label: `Sent ${formatDateTime(saved?.sentAt)}` }
  else if (approved) state = { tone: "success", label: `Approved by member ${formatDateTime(saved?.approvedAt)}` }
  else if (changesRequested) state = { tone: "accent", label: "Member asked for changes" }
  else if (saved) state = { tone: "info", label: "Waiting for member approval" }
  else state = { tone: "neutral", label: "No draft yet" }

  return (
    <Section title="Letter" actions={<StatusPill className="normal-case" tone={state.tone}>{state.label}</StatusPill>}>
      {changesRequested && !sent && (
        <Callout tone="accent" title="Member asked for changes">
          {request.memberResponse?.note || "No note given."} · {formatDateTime(request.memberResponse?.at)}
        </Callout>
      )}
      {sent && (
        <Callout tone="success" title="Letter sent">
          Sent to {saved?.sentTo || saved?.recipientEmail} from {STAFF_MAILBOX}, cc {memberEmail || "the member"}.
          {saved?.messageId ? ` Message id ${saved.messageId}.` : ""}
        </Callout>
      )}
      {request.consent && request.consent.letterAuthorisation === false && (
        <Callout tone="danger" title="No letter authorisation">
          The member did not authorise People Power to send this letter on their behalf. Don&apos;t send it.
        </Callout>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Recipient email" hint={!emailOk && form.recipientEmail ? "Enter a valid email address." : undefined}>
          <input
            type="email"
            value={form.recipientEmail}
            disabled={readOnly}
            onChange={(e) => setForm((f) => ({ ...f, recipientEmail: e.target.value }))}
            placeholder="recipient@example.gov.ng"
            className={ppInput}
          />
        </Field>
        <Field label="Subject" hint={`Sent as “${request.ref} · ${form.subject || "…"}”`}>
          <input
            value={form.subject}
            disabled={readOnly}
            onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
            placeholder="e.g. Demand for repair of the Ojota drainage channel"
            className={ppInput}
          />
        </Field>
      </div>

      <Field label="Letter" className="mt-3">
        <div
          className={cn(
            "overflow-hidden rounded-lg border border-slate-300 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-200",
            readOnly && "bg-slate-50",
          )}
        >
          <textarea
            value={form.body}
            disabled={readOnly}
            onChange={(e) => setForm((f) => ({ ...f, body: stripDisclaimer(e.target.value, memberName) }))}
            rows={18}
            className="block w-full resize-y border-0 bg-transparent px-3 py-2 font-[inherit] text-sm leading-relaxed text-slate-900 focus:outline-none disabled:text-slate-600"
          />
          <div
            className="flex items-start gap-2 border-t border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700"
            aria-label="Required closing line (cannot be removed)"
          >
            <svg viewBox="0 0 24 24" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 1 1 8 0v3" strokeLinecap="round" />
            </svg>
            <span>
              {disclaimer}
              <span className="block text-[11px] text-slate-400">Required closing line — added to every letter and can&apos;t be removed.</span>
            </span>
          </div>
        </div>
      </Field>

      {canDeliver && !locked && !sent && (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <span className="mr-auto text-xs text-slate-500">
            {dirty && saved
              ? approved
                ? "You've edited the approved letter — saving sends it back to the member for approval."
                : "Unsaved changes."
              : !saved
                ? "Save the draft to send it to the member for approval."
                : approved
                  ? "Approved — ready to send."
                  : "Send unlocks once the member approves this draft."}
          </span>
          <Button variant="secondary" disabled={!canSave} loading={busy === "save"} onClick={() => setConfirm("save")}>
            {saved ? "Save & ask for approval" : "Save draft for approval"}
          </Button>
          <Button
            variant="primary"
            disabled={!canSend}
            loading={busy === "send"}
            onClick={() => setConfirm("send")}
            title={canSend ? undefined : "Available after the member approves the saved draft"}
          >
            Send letter
          </Button>
        </div>
      )}
      {!canDeliver && (
        <p className="mt-4 text-xs text-slate-400">You can read this letter. Editing and sending need “Work on requests”.</p>
      )}

      <PpConfirm
        open={confirm === "save"}
        title="Send this draft to the member?"
        description={
          approved
            ? "The member already approved the earlier version. Saving changes asks them to approve again before you can send."
            : "The member is notified and must approve the letter before it can be sent."
        }
        confirmLabel="Save draft"
        busy={busy === "save"}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          onSave({
            subject: form.subject.trim(),
            body: withDisclaimer(form.body, memberName),
            recipientEmail: form.recipientEmail.trim(),
          })
          setConfirm(null)
        }}
      />
      <PpConfirm
        open={confirm === "send"}
        title="Send the letter now?"
        description="This emails the recipient on the member's behalf. It can't be recalled."
        confirmLabel="Send letter"
        busy={busy === "send"}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          onSend()
          setConfirm(null)
        }}
      >
        <dl className="space-y-1.5 text-sm">
          <div className="flex gap-2"><dt className="w-16 text-slate-400">From</dt><dd className="text-slate-800">People Power &lt;{STAFF_MAILBOX}&gt;</dd></div>
          <div className="flex gap-2"><dt className="w-16 text-slate-400">To</dt><dd className="break-all text-slate-800">{saved?.recipientEmail}</dd></div>
          <div className="flex gap-2"><dt className="w-16 text-slate-400">Cc</dt><dd className="break-all text-slate-800">{memberEmail || "member"}</dd></div>
          <div className="flex gap-2"><dt className="w-16 text-slate-400">Subject</dt><dd className="text-slate-800">{request.ref} · {saved?.subject}</dd></div>
        </dl>
      </PpConfirm>
    </Section>
  )
}
