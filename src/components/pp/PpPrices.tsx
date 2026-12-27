/**
 * People Power service prices (pp_prices.manage).
 * Prices are stored in kobo and edited here in naira.
 */
import React, { useEffect, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Button,
  Callout,
  NoAccess,
  PageHeader,
  Panel,
  TableSkeleton,
  Tag,
} from "@/components/ui/admin-kit"
import { cn } from "@/lib/utils"
import { AdminPermission } from "@/lib/adminPermissions"
import {
  PLACEHOLDER_PRICES_KOBO,
  TYPE_LABEL,
  formatNaira,
  ppApi,
  type PpPrice,
} from "@/lib/ppServicesApi"
import { ErrorBox, Field, ppInput } from "./PpUi"

type Can = (perm: string | string[]) => boolean

interface Draft {
  code: string
  type: PpPrice["type"]
  tier: PpPrice["tier"]
  name: string
  description: string
  naira: string
  turnaroundHours: string
  active: boolean
  placeholder?: boolean
}

const toDraft = (p: PpPrice): Draft => ({
  code: p.code,
  type: p.type,
  tier: p.tier,
  name: p.name || "",
  description: p.description || "",
  naira: String((Number(p.priceKobo) || 0) / 100),
  turnaroundHours: String(p.turnaroundHours ?? ""),
  active: Boolean(p.active),
  placeholder: p.placeholder,
})

const toKobo = (naira: string) => Math.round(Number(String(naira).replace(/[,\s₦]/g, "")) * 100)

const isPlaceholder = (code: string, kobo: number, flag?: boolean) =>
  flag === true || (PLACEHOLDER_PRICES_KOBO[code] !== undefined && PLACEHOLDER_PRICES_KOBO[code] === kobo)

function rowErrors(d: Draft): string[] {
  const errs: string[] = []
  if (!d.name.trim()) errs.push("name")
  const k = toKobo(d.naira)
  if (!Number.isFinite(k) || k <= 0) errs.push("price")
  const h = Number(d.turnaroundHours)
  if (!Number.isInteger(h) || h < 1 || h > 24 * 60) errs.push("turnaround")
  return errs
}

export default function PpPrices({ can }: { can: Can }) {
  const mayManage = can(AdminPermission.PpPricesManage)
  const qc = useQueryClient()
  const prices = useQuery({ queryKey: ["pp", "prices"], queryFn: () => ppApi.prices(), enabled: mayManage, retry: 1 })
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (prices.data) setDrafts(prices.data.items.map(toDraft))
  }, [prices.data])

  const original = useMemo(
    () => new Map<string, Draft>((prices.data?.items || []).map((p): [string, Draft] => [p.code, toDraft(p)])),
    [prices.data],
  )
  const changed = drafts.filter((d) => {
    const o = original.get(d.code)
    return !o || JSON.stringify({ ...o, placeholder: undefined }) !== JSON.stringify({ ...d, placeholder: undefined })
  })
  const invalid = drafts.filter((d) => rowErrors(d).length)
  const placeholderLive = (prices.data?.items || []).some((p) => isPlaceholder(p.code, Number(p.priceKobo), p.placeholder))

  const update = (code: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d) => (d.code === code ? { ...d, ...patch } : d)))

  const save = async () => {
    setSaving(true)
    try {
      const items: PpPrice[] = changed.map((d) => ({
        code: d.code,
        type: d.type,
        tier: d.tier,
        name: d.name.trim(),
        description: d.description.trim(),
        priceKobo: toKobo(d.naira),
        turnaroundHours: Number(d.turnaroundHours),
        active: d.active,
      }))
      const res = await ppApi.savePrices(items)
      if (Array.isArray(res?.items) && res.items.length) qc.setQueryData(["pp", "prices"], { items: res.items })
      else await qc.invalidateQueries({ queryKey: ["pp", "prices"] })
      toast.success(`Saved ${items.length} price${items.length === 1 ? "" : "s"}`)
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save the prices")
    } finally {
      setSaving(false)
    }
  }

  if (!mayManage) {
    return (
      <Panel>
        <NoAccess permission={AdminPermission.PpPricesManage} />
      </Panel>
    )
  }

  return (
    <>
      <PageHeader
        title="Service prices"
        description="What People Power members pay for a petition review or a letter, and how fast we promise to deliver. Changes apply to new requests only."
        actions={
          <>
            <Button variant="subtle" disabled={!changed.length || saving} onClick={() => prices.data && setDrafts(prices.data.items.map(toDraft))}>
              Discard
            </Button>
            <Button variant="primary" disabled={!changed.length || invalid.length > 0} loading={saving} onClick={save}>
              Save changes{changed.length ? ` (${changed.length})` : ""}
            </Button>
          </>
        }
      />

      {placeholderLive && (
        <Callout tone="warning" title="Placeholder prices — confirm with Evans before launch">
          One or more services still carry the seeded placeholder price. Don&apos;t switch the services on for members
          until Evans has confirmed the real prices and turnaround times.
        </Callout>
      )}

      <Panel>
        {prices.isPending ? (
          <TableSkeleton rows={4} cols={5} />
        ) : prices.isError ? (
          <ErrorBox message={(prices.error as any)?.message || "The prices service didn't answer."} onRetry={() => prices.refetch()} />
        ) : drafts.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-500">No services are set up yet.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {drafts.map((d) => {
              const errs = rowErrors(d)
              const kobo = toKobo(d.naira)
              const ph = isPlaceholder(d.code, kobo, original.get(d.code)?.naira === d.naira ? d.placeholder : undefined)
              const dirty = changed.some((c) => c.code === d.code)
              return (
                <li key={d.code} className={cn("px-4 py-4 md:px-5", dirty && "bg-amber-50/40")}>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <Tag tone={d.type === "letter" ? "info" : "accent"}>{TYPE_LABEL[d.type] || d.type}</Tag>
                    <Tag tone={d.tier === "urgent" ? "danger" : "neutral"}>{d.tier === "urgent" ? "Urgent" : "Standard"}</Tag>
                    <span className="font-mono text-[11px] text-slate-400">{d.code}</span>
                    {ph && <Tag tone="warning">Placeholder</Tag>}
                    {dirty && <span className="text-[11px] font-semibold text-amber-700">Unsaved</span>}
                    <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                      <span className={cn("text-xs font-semibold", d.active ? "text-emerald-700" : "text-slate-400")}>
                        {d.active ? "Active" : "Off"}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={d.active}
                        aria-label={`${d.name || d.code} active`}
                        onClick={() => update(d.code, { active: !d.active })}
                        className={cn(
                          "relative h-5 w-9 rounded-full transition-colors",
                          d.active ? "bg-emerald-600" : "bg-slate-300",
                        )}
                      >
                        <span
                          className={cn(
                            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
                            d.active ? "left-[18px]" : "left-0.5",
                          )}
                        />
                      </button>
                    </label>
                  </div>
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_150px_140px]">
                    <Field label="Name">
                      <input
                        value={d.name}
                        onChange={(e) => update(d.code, { name: e.target.value })}
                        className={cn(ppInput, errs.includes("name") && "border-rose-400")}
                      />
                    </Field>
                    <Field label="Description">
                      <input
                        value={d.description}
                        onChange={(e) => update(d.code, { description: e.target.value })}
                        className={ppInput}
                      />
                    </Field>
                    <Field
                      label="Price (₦)"
                      hint={errs.includes("price") ? <span className="text-rose-600">Enter an amount above ₦0</span> : formatNaira(kobo)}
                    >
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">₦</span>
                        <input
                          inputMode="decimal"
                          value={d.naira}
                          onChange={(e) => update(d.code, { naira: e.target.value.replace(/[^\d.,]/g, "") })}
                          className={cn(ppInput, "pl-7 tabular-nums", errs.includes("price") && "border-rose-400")}
                        />
                      </div>
                    </Field>
                    <Field
                      label="Turnaround (hours)"
                      hint={
                        errs.includes("turnaround") ? (
                          <span className="text-rose-600">Whole hours, 1 or more</span>
                        ) : Number(d.turnaroundHours) >= 24 ? (
                          `${+(Number(d.turnaroundHours) / 24).toFixed(1)} day${Number(d.turnaroundHours) === 24 ? "" : "s"}`
                        ) : undefined
                      }
                    >
                      <input
                        inputMode="numeric"
                        value={d.turnaroundHours}
                        onChange={(e) => update(d.code, { turnaroundHours: e.target.value.replace(/\D/g, "") })}
                        className={cn(ppInput, "tabular-nums", errs.includes("turnaround") && "border-rose-400")}
                      />
                    </Field>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
      <p className="mt-3 text-xs text-slate-400">
        Prices are in naira and saved in kobo. Placeholder values from setup: review ₦5,000 / ₦10,000 urgent, letter
        ₦10,000 / ₦20,000 urgent.
      </p>
    </>
  )
}
