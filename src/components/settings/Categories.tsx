/**
 * Settings -> Categories (categories.manage).
 *
 * One console serves both sites: pick People Power or ExpertHub, then add, rename, reorder
 * and deactivate categories and their sub-categories — as many as you like. These are the
 * lists every dropdown on the site uses (sign-up, organisation setup, Find NGO/Lawyer,
 * messaging). Nothing is deleted: deactivating hides a value from the dropdowns while
 * profiles and messages that already use it keep showing it. The stored value of an entry
 * never changes, so renaming is always safe.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Button, Callout, NoAccess, PageHeader, Panel, TableSkeleton, Tabs, Tag } from "@/components/ui/admin-kit"
import { cn } from "@/lib/utils"
import { AdminPermission } from "@/lib/adminPermissions"
import { SITES, categoriesApi, type AdminCategory, type AdminSubcategory, type CategorySite } from "@/lib/categoriesApi"

type Can = (perm: string | string[]) => boolean

const input =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00401C] focus:outline-none focus:ring-2 focus:ring-[#00401C]/20"

const Arrow = ({ dir }: { dir: "up" | "down" }) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {dir === "up" ? <path d="m6 15 6-6 6 6" /> : <path d="m6 9 6 6 6-6" />}
  </svg>
)

function MoveButtons({ index, count, onMove, label }: { index: number; count: number; onMove: (to: number) => void; label: string }) {
  return (
    <div className="flex flex-col">
      <button type="button" disabled={index === 0} onClick={() => onMove(index - 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move ${label} up`}>
        <Arrow dir="up" />
      </button>
      <button type="button" disabled={index === count - 1} onClick={() => onMove(index + 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move ${label} down`}>
        <Arrow dir="down" />
      </button>
    </div>
  )
}

function InlineName({ value, onSave, className }: { value: string; onSave: (v: string) => Promise<void>; className?: string }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  useEffect(() => setDraft(value), [value])
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className={cn("group inline-flex min-w-0 items-center gap-1.5 text-left", className)} title="Rename">
        <span className="truncate">{value}</span>
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-none text-slate-400 group-hover:text-slate-700" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-4-4L4 16v4Z" />
        </svg>
      </button>
    )
  const save = async () => {
    const v = draft.trim()
    if (v.length < 2 || v === value) return setEditing(false)
    setSaving(true)
    try {
      await onSave(v)
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save()
          if (e.key === "Escape") setEditing(false)
        }}
        className={cn(input, "h-9")}
        aria-label="New name"
      />
      <Button size="sm" variant="primary" loading={saving} onClick={save}>
        Save
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
        Cancel
      </Button>
    </span>
  )
}

export default function Categories({ can }: { can: Can }) {
  const allowed = can(AdminPermission.CategoriesManage)
  const [site, setSite] = useState<CategorySite>("peoplespower")
  const [items, setItems] = useState<AdminCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [showInactive, setShowInactive] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [newName, setNewName] = useState("")
  const [adding, setAdding] = useState(false)
  const [subDraft, setSubDraft] = useState<Record<string, { name: string; group: string }>>({})

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const { categories } = await categoriesApi.list(site)
      setItems(categories)
      setOpen((o) => (Object.keys(o).length ? o : categories[0] ? { [categories[0]._id]: true } : {}))
    } catch (e: any) {
      setError(e?.message || "Could not load categories")
    } finally {
      setLoading(false)
    }
  }, [site])

  useEffect(() => {
    if (allowed) load()
  }, [allowed, load])

  const replace = (cat: AdminCategory) => setItems((list) => list.map((c) => (c._id === cat._id ? cat : c)))
  const run = async (fn: () => Promise<any>, ok?: string) => {
    try {
      const out = await fn()
      if (ok) toast.success(ok)
      return out
    } catch (e: any) {
      toast.error(e?.message || "That did not work. Please try again.")
      return null
    }
  }

  const visible = useMemo(() => items.filter((c) => showInactive || c.active), [items, showInactive])
  const siteInfo = SITES.find((s) => s.key === site)!

  if (!allowed) return <Panel><NoAccess permission={AdminPermission.CategoriesManage} /></Panel>

  const addCategory = async () => {
    const name = newName.trim()
    if (name.length < 2) return toast.error("Type a category name (at least 2 characters).")
    setAdding(true)
    const cat = await run(() => categoriesApi.create(site, { name }), `Added "${name}"`)
    setAdding(false)
    if (cat) {
      setItems((list) => [...list, cat])
      setOpen((o) => ({ ...o, [cat._id]: true }))
      setNewName("")
    }
  }

  const moveCategory = async (from: number, to: number) => {
    const list = [...visible]
    const [moved] = list.splice(from, 1)
    list.splice(to, 0, moved)
    const hidden = items.filter((c) => !list.includes(c))
    const next = [...list, ...hidden]
    setItems(next)
    const out = await run(() => categoriesApi.reorder(site, next.map((c) => c._id)))
    if (Array.isArray(out)) setItems(out)
  }

  const moveSub = async (cat: AdminCategory, subs: AdminSubcategory[], from: number, to: number) => {
    const list = [...subs]
    const [moved] = list.splice(from, 1)
    list.splice(to, 0, moved)
    const rest = cat.subcategories.filter((s) => !list.includes(s))
    replace({ ...cat, subcategories: [...list, ...rest] })
    const out = await run(() => categoriesApi.reorderSubs(cat._id, [...list, ...rest].map((s) => s._id)))
    if (out) replace(out)
  }

  const addSub = async (cat: AdminCategory) => {
    const d = subDraft[cat._id] || { name: "", group: "" }
    if (d.name.trim().length < 2) return toast.error("Type a sub-category name (at least 2 characters).")
    const out = await run(() => categoriesApi.addSub(cat._id, { name: d.name.trim(), group: d.group.trim() }), `Added "${d.name.trim()}" to ${cat.name}`)
    if (out) {
      replace(out)
      setSubDraft((s) => ({ ...s, [cat._id]: { name: "", group: d.group } }))
    }
  }

  return (
    <div>
      <PageHeader
        title="Categories"
        description="The categories and sub-categories people choose when they create an account or an organisation, and when they send a message or use Find NGO/Lawyer. Add as many as you need; changes appear on the site within a minute."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const out = await run(() => categoriesApi.seed(site))
              if (out) {
                toast.success(out.added ? `Restored ${out.added} default categor${out.added === 1 ? "y" : "ies"}` : "All default categories are already there")
                setItems(out.categories || [])
              }
            }}
          >
            Restore missing defaults
          </Button>
        }
      />

      <Tabs
        tabs={SITES.map((s) => ({ key: s.key, label: s.label }))}
        value={site}
        onChange={(k) => {
          setSite(k)
          setOpen({})
        }}
        className="mb-4"
      />

      <Panel className="mb-4 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <label className="block flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">New category on {siteInfo.label}</span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCategory()}
              placeholder={site === "peoplespower" ? "e.g. Journalist / media" : "e.g. Hospitality"}
              className={input}
            />
          </label>
          <Button variant="primary" loading={adding} onClick={addCategory} className="h-10">
            Add category
          </Button>
          <label className="flex h-10 items-center gap-2 text-sm text-slate-600 md:ml-2">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
            Show deactivated
          </label>
        </div>
      </Panel>

      {error && (
        <Callout tone="danger" title="Could not load categories" className="mb-4">
          {error}{" "}
          <button type="button" onClick={load} className="font-semibold underline">
            Try again
          </button>
        </Callout>
      )}

      {loading ? (
        <Panel>
          <TableSkeleton rows={6} cols={3} />
        </Panel>
      ) : (
        <ul className="m-0 list-none space-y-3 p-0">
          {visible.map((cat, i) => {
            const subs = cat.subcategories.filter((s) => showInactive || s.active)
            const activeSubs = cat.subcategories.filter((s) => s.active).length
            const isOpen = !!open[cat._id]
            const d = subDraft[cat._id] || { name: "", group: "" }
            const groups = Array.from(new Set(cat.subcategories.map((s) => s.group).filter(Boolean)))
            return (
              <li key={cat._id}>
                <Panel className={cn("overflow-hidden", !cat.active && "opacity-70")}>
                  <div className="flex items-start gap-2 p-3 md:items-center md:p-4">
                    <MoveButtons index={i} count={visible.length} onMove={(to) => moveCategory(i, to)} label={cat.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <InlineName
                          value={cat.name}
                          className="text-[15px] font-semibold text-slate-900"
                          onSave={async (name) => {
                            const out = await run(() => categoriesApi.update(cat._id, { name }), "Renamed")
                            if (out) replace(out)
                          }}
                        />
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500" title="Stored value (never changes)">
                          {cat.value}
                        </code>
                        {!cat.active && <Tag tone="warning">Deactivated</Tag>}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span>
                          {activeSubs} sub-categor{activeSubs === 1 ? "y" : "ies"}
                        </span>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={cat.forOrgs}
                            onChange={async (e) => {
                              const out = await run(() => categoriesApi.update(cat._id, { forOrgs: e.target.checked }))
                              if (out) replace(out)
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                          Organisations
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={cat.recipient}
                            onChange={async (e) => {
                              const out = await run(() => categoriesApi.update(cat._id, { recipient: e.target.checked }))
                              if (out) replace(out)
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                          Can receive messages
                        </label>
                      </div>
                    </div>
                    <div className="flex flex-none flex-col items-end gap-2 md:flex-row md:items-center">
                      <Button size="sm" variant="subtle" onClick={() => setOpen((o) => ({ ...o, [cat._id]: !isOpen }))} aria-expanded={isOpen}>
                        {isOpen ? "Hide" : "Sub-categories"}
                      </Button>
                      {cat.active ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-700"
                          onClick={async () => {
                            if (!window.confirm(`Deactivate "${cat.name}"? It disappears from the dropdowns; people and organisations that already chose it keep it.`)) return
                            const out = await run(() => categoriesApi.deactivate(cat._id), "Deactivated")
                            if (out) replace(out)
                          }}
                        >
                          Deactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            const out = await run(() => categoriesApi.update(cat._id, { active: true }), "Reactivated")
                            if (out) replace(out)
                          }}
                        >
                          Reactivate
                        </Button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-slate-200 bg-slate-50/60 px-3 py-3 md:px-4">
                      {subs.length ? (
                        <ul className="m-0 list-none divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white p-0">
                          {subs.map((sub, j) => (
                            <li key={sub._id} className={cn("flex items-center gap-2 px-2 py-1.5", !sub.active && "opacity-60")}>
                              <MoveButtons index={j} count={subs.length} onMove={(to) => moveSub(cat, subs, j, to)} label={sub.name} />
                              <div className="min-w-0 flex-1">
                                <InlineName
                                  value={sub.name}
                                  className="text-sm font-medium text-slate-800"
                                  onSave={async (name) => {
                                    const out = await run(() => categoriesApi.updateSub(cat._id, sub._id, { name }), "Renamed")
                                    if (out) replace(out)
                                  }}
                                />
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                  {sub.group && <Tag tone="success">{sub.group}</Tag>}
                                  <code className="rounded bg-slate-100 px-1 py-0.5">{sub.value}</code>
                                  {!sub.active && <Tag tone="warning">Deactivated</Tag>}
                                </div>
                              </div>
                              {sub.active ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-rose-700"
                                  onClick={async () => {
                                    const out = await run(() => categoriesApi.deactivateSub(cat._id, sub._id), `Deactivated "${sub.name}"`)
                                    if (out) replace(out)
                                  }}
                                >
                                  Deactivate
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={async () => {
                                    const out = await run(() => categoriesApi.updateSub(cat._id, sub._id, { active: true }), "Reactivated")
                                    if (out) replace(out)
                                  }}
                                >
                                  Reactivate
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="m-0 text-sm text-slate-500">No sub-categories yet.</p>
                      )}
                      <div className="mt-3 flex flex-col gap-2 md:flex-row">
                        <input
                          value={d.name}
                          onChange={(e) => setSubDraft((s) => ({ ...s, [cat._id]: { ...d, name: e.target.value } }))}
                          onKeyDown={(e) => e.key === "Enter" && addSub(cat)}
                          placeholder={`New sub-category under ${cat.short || cat.name}`}
                          className={cn(input, "md:flex-[2]")}
                        />
                        <input
                          value={d.group}
                          list={`groups-${cat._id}`}
                          onChange={(e) => setSubDraft((s) => ({ ...s, [cat._id]: { ...d, group: e.target.value } }))}
                          placeholder="Group (optional), e.g. Human rights"
                          className={cn(input, "md:flex-1")}
                        />
                        <datalist id={`groups-${cat._id}`}>
                          {groups.map((g) => (
                            <option key={g} value={g} />
                          ))}
                        </datalist>
                        <Button variant="primary" onClick={() => addSub(cat)} className="h-10">
                          Add sub-category
                        </Button>
                      </div>
                    </div>
                  )}
                </Panel>
              </li>
            )
          })}
          {!visible.length && !error && (
            <li>
              <Panel className="p-6 text-center text-sm text-slate-500">No categories on {siteInfo.label} yet. Add one above, or restore the defaults.</Panel>
            </li>
          )}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-500">
        {siteInfo.label} ({siteInfo.domain}) reads these lists from the API. The grey value under each name is what is stored on profiles and messages; it never changes, so renaming is safe.
      </p>
    </div>
  )
}
