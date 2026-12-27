/**
 * People Power service prices (pp_prices.manage).
 * People Power is global: members in Nigeria pay in NGN, members everywhere else in USD. Each service has both
 * prices, stored in minor units (`prices: { NGN: kobo, USD: cents }`, plus `priceKobo` = NGN for older clients)
 * and edited here in naira and dollars.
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
  CURRENCY_SYMBOL,
  PLACEHOLDER_PRICES,
  PP_CURRENCIES,
  TYPE_LABEL,
  formatMoney,
  ppApi,
  type PpCurrency,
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
  /** Major units as typed, per currency ("5000" naira, "5" dollars). "" = not set. */
  amounts: Record<PpCurrency, string>
  /** Currencies the backend already has a price for (a set price can't be emptied). */
  known: PpCurrency[]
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
  amounts: {
    NGN: String((Number(p.prices?.NGN ?? p.priceKobo) || 0) / 100),
    USD: typeof p.prices?.USD === "number" ? String(p.prices.USD / 100) : "",
  },
  known: PP_CURRENCIES.filter((c) => (c === "NGN" ? typeof (p.prices?.NGN ?? p.priceKobo) === "number" : typeof p.prices?.[c] === "number")),
  turnaroundHours: String(p.turnaroundHours ?? ""),
  active: Boolean(p.active),
  placeholder: p.placeholder,
})

/** "5,000" -> 500000 (kobo / cents). NaN when empty or not a number. */
const toMinor = (major: string) => {
  const t = String(major || "").replace(/[,\s₦$]/g, "")
  return t ? Math.round(Number(t) * 100) : NaN
}

const isPlaceholderAmount = (code: string, cur: PpCurrency, minor: number) =>
  PLACEHOLDER_PRICES[cur][code] !== undefined && PLACEHOLDER_PRICES[cur][code] === minor

function rowErrors(d: Draft): string[] {
  const errs: string[] = []
  if (!d.name.trim()) errs.push("name")
  for (const cur of PP_CURRENCIES) {
    const raw = d.amounts[cur].trim()
    // NGN is always required; USD becomes required once the backend has one (older backends have only NGN).
    if (!raw && cur === "USD" && !d.known.includes("USD")) continue
    const m = toMinor(raw)
    if (!Number.isFinite(m) || m <= 0) errs.push(`price_${cur}`)
  }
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
  const placeholderLive = (prices.data?.items || []).some(
    (p) =>
      p.placeholder === true ||
      isPlaceholderAmount(p.code, "NGN", Number(p.prices?.NGN ?? p.priceKobo)) ||
      (typeof p.prices?.USD === "number" && isPlaceholderAmount(p.code, "USD", p.prices.USD)),
  )
  const usdMissing = (prices.data?.items || []).length > 0 && (prices.data?.items || []).every((p) => typeof p.prices?.USD !== "number")

  const update = (code: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d) => (d.code === code ? { ...d, ...patch } : d)))

  const save = async () => {
    setSaving(true)
    try {
      const items: PpPrice[] = changed.map((d) => {
        const ngn = toMinor(d.amounts.NGN)
        const usd = toMinor(d.amounts.USD)
        return {
          code: d.code,
          type: d.type,
          tier: d.tier,
          name: d.name.trim(),
          description: d.description.trim(),
          priceKobo: ngn,
          prices: { NGN: ngn, ...(Number.isFinite(usd) ? { USD: usd } : {}) },
          turnaroundHours: Number(d.turnaroundHours),
          active: d.active,
        }
      })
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
        description="What People Power members pay for a petition review or a letter, and how fast we promise to deliver. Members in Nigeria pay the NGN price; members in every other country pay the USD price. Changes apply to new requests only."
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

      {usdMissing && !prices.isPending && !prices.isError && (
        <Callout tone="info" title="No USD prices yet">
          The prices service hasn&apos;t sent any USD prices yet (the global pricing update may not be live). You can
          type them in now; they are saved once the service accepts them.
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
              const o = original.get(d.code)
              const ph =
                (d.placeholder === true && !!o && JSON.stringify(o.amounts) === JSON.stringify(d.amounts)) ||
                PP_CURRENCIES.some((cur) => isPlaceholderAmount(d.code, cur, toMinor(d.amounts[cur])))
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
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.7fr)_150px_150px_130px]">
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
                    {PP_CURRENCIES.map((cur) => {
                      const bad = errs.includes(`price_${cur}`)
                      const sym = CURRENCY_SYMBOL[cur]
                      const minor = toMinor(d.amounts[cur])
                      return (
                        <Field
                          key={cur}
                          label={cur === "NGN" ? "NGN price (Nigeria)" : "USD price (elsewhere)"}
                          hint={
                            bad ? (
                              <span className="text-rose-600">Enter an amount above {sym}0</span>
                            ) : Number.isFinite(minor) ? (
                              formatMoney(minor, cur)
                            ) : (
                              <span className="text-slate-400">Not set yet</span>
                            )
                          }
                        >
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{sym}</span>
                            <input
                              inputMode="decimal"
                              aria-label={`${d.name || d.code} price in ${cur}`}
                              value={d.amounts[cur]}
                              onChange={(e) => update(d.code, { amounts: { ...d.amounts, [cur]: e.target.value.replace(/[^\d.,]/g, "") } })}
                              className={cn(ppInput, "pl-7 tabular-nums", bad && "border-rose-400")}
                            />
                          </div>
                        </Field>
                      )
                    })}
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
        Prices are typed in naira / dollars and saved in kobo / cents. Members in Nigeria see NGN; everyone else sees USD.
        Placeholder values from setup: review ₦5,000 / ₦10,000 urgent, letter ₦10,000 / ₦20,000 urgent; review $5 / $10
        urgent, letter $10 / $20 urgent.
      </p>
    </>
  )
}
