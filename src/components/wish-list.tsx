import { useState, type FormEvent } from "react"
import {
  Check,
  Edit2,
  ExternalLink,
  Gift as GiftIcon,
  Plus,
  Search,
  Trash2,
} from "lucide-react"
import { NavLink } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { gifts as originalWishList } from "@/data/gifts"
import type { Database, GiftCategory } from "@/lib/database.types"
import { fetchLinkPreview } from "@/lib/link-preview"
import type { LinkPreview } from "@/lib/link-preview"
import { notifyError, notifyInfo, notifySuccess } from "@/lib/notifications"
import type { GiftElfSupabaseClient } from "@/lib/supabase"

type Gift = Database["public"]["Tables"]["gifts"]["Row"]
type List = Database["public"]["Tables"]["wish_lists"]["Row"]
type Claim = Database["public"]["Tables"]["claims"]["Row"]
type TeamUp = Database["public"]["Tables"]["team_ups"]["Row"]

type Props = {
  client: GiftElfSupabaseClient
  familyId: string
  familyYear: number
  ownerId: string
  childId: string | null
  canManage?: boolean
  userId: string
  lists: List[]
  gifts: Gift[]
  claims: Claim[]
  teamUps: TeamUp[]
  pendingId: string
  loading: boolean
  refresh: () => Promise<void>
  claimGift: (id: string) => Promise<void>
  confirmPurchase: (id: string, proofUrl: string) => Promise<void>
  releaseClaim: (id: string) => Promise<void>
  createTeamUp: (id: string) => Promise<void>
}

type GiftForm = {
  title: string
  url: string
  image: string
  price: string
  category: GiftCategory
  notes: string
}

const blankGift: GiftForm = {
  title: "",
  url: "",
  image: "",
  price: "",
  category: "want",
  notes: "",
}

const categories: { value: GiftCategory; label: string }[] = [
  { value: "want", label: "Wants" },
  { value: "need", label: "Needs" },
  { value: "gift_card", label: "Gift cards" },
  { value: "nice_to_have", label: "Nice-to-have" },
]

function webUrl(value: string) {
  if (!value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function categoryFromLegacy(category: string): GiftCategory {
  const normalized = category.toLowerCase()
  if (normalized.includes("card")) return "gift_card"
  if (normalized.includes("need") || normalized.includes("health"))
    return "need"
  if (normalized.includes("extra") || normalized.includes("nice"))
    return "nice_to_have"
  return "want"
}

export function WishList({
  client,
  familyId,
  familyYear,
  ownerId,
  childId,
  canManage = false,
  userId,
  lists,
  gifts,
  claims,
  teamUps,
  pendingId,
  loading,
  refresh,
  claimGift,
  confirmPurchase,
  releaseClaim,
  createTeamUp,
}: Props) {
  const own = ownerId === userId || canManage
  const ownerLists = lists.filter(
    (list) => list.owner_id === ownerId && list.child_id === childId
  )
  const [listId, setListId] = useState("")
  const selectedList =
    ownerLists.find((list) => list.id === listId) ?? ownerLists[0]
  const currentListId = selectedList?.id
  const [listName, setListName] = useState("")
  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [priceFilter, setPriceFilter] = useState("all")
  const [selected, setSelected] = useState<string[]>([])
  const [form, setForm] = useState<GiftForm>(blankGift)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formStep, setFormStep] = useState<"link" | "details">("link")
  const [previewData, setPreviewData] = useState<LinkPreview | null>(null)
  const [previewStatus, setPreviewStatus] = useState<
    "idle" | "found" | "unavailable"
  >("idle")
  const [sortOrder, setSortOrder] = useState<"newest" | "price" | "name">(
    "newest"
  )
  const [busy, setBusy] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [purchaseGiftId, setPurchaseGiftId] = useState<string | null>(null)
  const [purchaseProof, setPurchaseProof] = useState("")

  const term = search.trim().toLowerCase()
  const filtered = gifts.filter(
    (gift) =>
      gift.list_id === currentListId &&
      gift.owner_id === ownerId &&
      (categoryFilter === "all" || gift.category === categoryFilter) &&
      (priceFilter === "all" ||
        (gift.price !== null &&
          (priceFilter === "under25"
            ? gift.price < 25
            : priceFilter === "25to50"
              ? gift.price >= 25 && gift.price < 50
              : priceFilter === "50to100"
                ? gift.price >= 50 && gift.price < 100
                : gift.price >= 100))) &&
      [gift.title, gift.notes, gift.category, gift.store].some((value) =>
        value?.toLowerCase().includes(term)
      )
  )
  const sortedFiltered = [...filtered].sort((a, b) => {
    if (sortOrder === "name") return a.title.localeCompare(b.title)
    if (sortOrder === "price") {
      return (
        (a.price ?? Number.POSITIVE_INFINITY) -
        (b.price ?? Number.POSITIVE_INFINITY)
      )
    }
    return Date.parse(b.created_at) - Date.parse(a.created_at)
  })
  const detailGift = gifts.find((gift) => gift.id === detailId)
  const selectedVisible = filtered.filter((gift) => selected.includes(gift.id))
  const selectedItems = gifts.filter(
    (gift) => gift.list_id === currentListId && selected.includes(gift.id)
  )

  function report(error: unknown) {
    notifyError(
      error instanceof Error
        ? error.message
        : "Something went wrong. Try again."
    )
  }

  async function createList(name: string, openItems = false) {
    name = name.trim()
    if (!name) {
      notifyError("Enter a list name.")
      return
    }
    setBusy(true)
    try {
      const { data, error } = await client
        .from("wish_lists")
        .insert({
          family_id: familyId,
          owner_id: ownerId,
          child_id: childId,
          name,
        })
        .select("*")
        .single()
      if (error) throw new Error(error.message)
      setListId(data.id)
      setListName("")
      setSelected([])
      await refresh()
      if (openItems) {
        setEditingId(null)
        setForm(blankGift)
        setFormStep("link")
        setPreviewData(null)
        setPreviewStatus("idle")
        setFormOpen(true)
      }
      notifySuccess("List created. Add your first item.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  function openNewGift() {
    setEditingId(null)
    setForm(blankGift)
    setFormStep("link")
    setPreviewData(null)
    setPreviewStatus("idle")
    setFormOpen(true)
  }

  async function fetchProductDetails() {
    const url = webUrl(form.url)
    if (!url) {
      notifyError("Enter a product link that starts with http:// or https://.")
      return
    }
    setBusy(true)
    try {
      const preview = await fetchLinkPreview(client, url)
      setPreviewData(preview)
      setForm((current) => ({
        ...current,
        title: preview.title ?? current.title,
        image: preview.image ?? current.image,
        price:
          preview.price === null ? current.price : preview.price.toString(),
        notes: preview.description ?? current.notes,
      }))
      setPreviewStatus(
        preview.title || preview.image || preview.price !== null
          ? "found"
          : "unavailable"
      )
      setFormStep("details")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  async function saveGift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedList) return
    const url = webUrl(form.url)
    const image = webUrl(form.image)
    if (
      (form.url.trim() && !url) ||
      (form.image.trim() &&
        !image &&
        !/^\/img\/[A-Za-z0-9_.-]+$/.test(form.image))
    ) {
      notifyError(
        "Product and image links must start with http:// or https://."
      )
      return
    }
    const price = form.price.trim() ? Number(form.price) : null
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      notifyError("Enter a valid non-negative price.")
      return
    }
    setBusy(true)
    try {
      const preview =
        !editingId && url
          ? (previewData ?? (await fetchLinkPreview(client, url)))
          : null
      const title =
        form.title.trim() ||
        preview?.title ||
        (url ? new URL(url).hostname : "")
      if (!title) throw new Error("Add an item name or product link.")
      const values = {
        title,
        url,
        image_url:
          image ||
          (form.image.startsWith("/img/") ? form.image : null) ||
          preview?.image ||
          null,
        store: url ? new URL(url).hostname.replace(/^www\./, "") : null,
        price: price ?? preview?.price ?? null,
        category: form.category,
        notes: form.notes.trim() || preview?.description || null,
      }
      const result = editingId
        ? await client
            .from("gifts")
            .update(values)
            .eq("id", editingId)
            .eq("owner_id", ownerId)
            .eq("list_id", selectedList.id)
        : await client.from("gifts").insert({
            ...values,
            family_id: familyId,
            owner_id: ownerId,
            list_id: selectedList.id,
          })
      if (result.error) throw new Error(result.error.message)
      setForm(blankGift)
      setEditingId(null)
      setPreviewData(null)
      setPreviewStatus("idle")
      setFormOpen(false)
      await refresh()
      notifySuccess(editingId ? "Item updated." : "Added to your list.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  async function deleteSelected() {
    if (!selectedList || selectedItems.length === 0) return
    if (
      !window.confirm(
        `Delete ${selectedItems.length} selected item(s)? Claims and team-ups for them will also be removed.`
      )
    )
      return
    setBusy(true)
    try {
      const { error } = await client
        .from("gifts")
        .delete()
        .eq("owner_id", ownerId)
        .eq("list_id", selectedList.id)
        .in(
          "id",
          selectedItems.map((gift) => gift.id)
        )
      if (error) throw new Error(error.message)
      setSelected([])
      await refresh()
      notifySuccess("Selected items deleted.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  async function importOriginalList() {
    if (!selectedList) return
    setBusy(true)
    try {
      const existing = new Set(
        gifts
          .filter((gift) => gift.list_id === selectedList.id)
          .map((gift) => gift.title)
      )
      const additions = originalWishList
        .filter((gift) => !existing.has(gift.title))
        .map((gift) => ({
          family_id: familyId,
          owner_id: ownerId,
          list_id: selectedList.id,
          title: gift.title,
          url: webUrl(gift.link),
          store: webUrl(gift.link)
            ? new URL(gift.link).hostname.replace(/^www\./, "")
            : null,
          price: Number(gift.price.replace(/[^0-9.]/g, "")) || null,
          category: categoryFromLegacy(gift.category),
          image_url: gift.image,
        }))
      if (!additions.length) {
        notifyInfo("Your original list is already imported.")
        return
      }
      const { error } = await client.from("gifts").insert(additions)
      if (error) throw new Error(error.message)
      await refresh()
      notifySuccess(`Imported ${additions.length} items.`)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  function renderClaimActions(gift: Gift) {
    const claim = claims.find((item) => item.gift_id === gift.id)
    const teamUp = teamUps.find((item) => item.gift_id === gift.id)
    return claim ? (
      <div className="min-w-48 space-y-2">
        {claim.purchased_at ? (
          <>
            <span className="block text-sm font-semibold">Purchased</span>
            {claim.purchase_proof_url && (
              <a
                className="block text-sm text-accent-red underline"
                href={claim.purchase_proof_url}
                rel="noreferrer"
                target="_blank"
              >
                View purchase proof
              </a>
            )}
            {teamUp && (
              <NavLink
                className="block text-sm text-accent-red underline"
                to="/team-ups"
              >
                View team-up
              </NavLink>
            )}
          </>
        ) : claim.claimed_by === userId ? (
          <>
            <span className="block text-sm">Claimed by you</span>
            {purchaseGiftId === gift.id ? (
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  void confirmPurchase(gift.id, purchaseProof)
                }}
              >
                <Input
                  aria-label={`Purchase proof link for ${gift.title}`}
                  maxLength={2048}
                  onChange={(event) => setPurchaseProof(event.target.value)}
                  placeholder="https:// proof link"
                  required
                  type="url"
                  value={purchaseProof}
                />
                <div className="flex flex-wrap gap-1">
                  <Button
                    disabled={pendingId === gift.id}
                    size="sm"
                    type="submit"
                  >
                    Confirm purchase
                  </Button>
                  <Button
                    onClick={() => {
                      setPurchaseGiftId(null)
                      setPurchaseProof("")
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                disabled={pendingId === gift.id}
                onClick={() => {
                  setPurchaseProof("")
                  setPurchaseGiftId(gift.id)
                }}
                size="sm"
                type="button"
              >
                Mark purchased
              </Button>
            )}
          </>
        ) : (
          <span className="block text-sm">Already taken</span>
        )}
        {claim.claimed_by === userId && !teamUp && (
          <Button
            disabled={pendingId === gift.id}
            onClick={() => {
              if (
                !claim.purchased_at ||
                window.confirm(
                  "Remove this claim and its purchase confirmation?"
                )
              ) {
                setPurchaseGiftId(null)
                setPurchaseProof("")
                void releaseClaim(gift.id)
              }
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            Undo claim
          </Button>
        )}
      </div>
    ) : teamUp ? (
      <NavLink className="text-accent-red underline" to="/team-ups">
        {teamUp.status === "funded" ? "Purchased" : "Team-up in progress"}
      </NavLink>
    ) : (
      <div className="flex gap-1">
        <Button
          disabled={pendingId === gift.id}
          onClick={() => void claimGift(gift.id)}
          size="sm"
        >
          I&apos;ll get this
        </Button>
        {gift.price !== null && gift.price >= 60 && (
          <Button
            disabled={pendingId === gift.id}
            onClick={() => void createTeamUp(gift.id)}
            size="sm"
            variant="outline"
          >
            Team up
          </Button>
        )}
      </div>
    )
  }

  function edit(gift: Gift) {
    setEditingId(gift.id)
    setFormStep("details")
    setPreviewData(null)
    setPreviewStatus("idle")
    setForm({
      title: gift.title,
      url: gift.url ?? "",
      image: gift.image_url ?? "",
      price: gift.price?.toString() ?? "",
      category: gift.category,
      notes: gift.notes ?? "",
    })
    setFormOpen(true)
  }

  if (loading) {
    return (
      <p className="rounded-xl bg-muted p-5 text-sm text-muted-foreground">
        Loading lists…
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {!selectedList ? (
        <div className="space-y-3 rounded-xl bg-muted p-5">
          <p className="text-sm text-muted-foreground">
            {own
              ? `Start your ${familyYear} wish list and add items.`
              : "No lists have been created yet."}
          </p>
          {own && (
            <Button
              disabled={busy}
              onClick={() => void createList(`${familyYear} Wish List`, true)}
              type="button"
            >
              <Plus aria-hidden="true" /> Start {familyYear} list
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <label className="relative block min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search items"
                className="h-12 rounded-full bg-white pr-4 pl-12 text-base sm:max-w-sm"
                placeholder="Search items..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            {own && (
              <Button
                className="hidden h-12 rounded-full sm:inline-flex"
                onClick={openNewGift}
                type="button"
              >
                <Plus aria-hidden="true" /> Add item
              </Button>
            )}
          </div>
          {ownerLists.length > 1 && (
            <div
              aria-label="Wish lists"
              className="no-scrollbar flex gap-2 overflow-x-auto"
              role="group"
            >
              {ownerLists.map((list) => (
                <button
                  aria-pressed={selectedList.id === list.id}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${selectedList.id === list.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                  key={list.id}
                  onClick={() => {
                    setListId(list.id)
                    setSelected([])
                    setFormOpen(false)
                    setEditingId(null)
                  }}
                  type="button"
                >
                  {list.name}
                </button>
              ))}
            </div>
          )}
          <div
            aria-label="Filter by category"
            className="no-scrollbar flex gap-2 overflow-x-auto"
            role="group"
          >
            <button
              aria-pressed={categoryFilter === "all"}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${categoryFilter === "all" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
              onClick={() => setCategoryFilter("all")}
              type="button"
            >
              All
            </button>
            {categories.map((category) => (
              <button
                aria-pressed={categoryFilter === category.value}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${categoryFilter === category.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                key={category.value}
                onClick={() => setCategoryFilter(category.value)}
                type="button"
              >
                {category.label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>
              {filtered.length} {filtered.length === 1 ? "item" : "items"}
            </span>
            <label className="flex items-center gap-2">
              <span>Sort:</span>
              <select
                aria-label="Sort items"
                className="max-w-36 rounded-lg border border-border bg-white px-2 py-1.5 font-medium text-foreground"
                onChange={(event) =>
                  setSortOrder(event.target.value as typeof sortOrder)
                }
                value={sortOrder}
              >
                <option value="newest">Newest</option>
                <option value="price">Price</option>
                <option value="name">Name</option>
              </select>
            </label>
          </div>
          <details className="group rounded-xl bg-muted/60 px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold">
              Filters &amp; list options
            </summary>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by price"
                className="h-10 rounded-lg border border-border bg-white px-3 text-sm"
                value={priceFilter}
                onChange={(event) => setPriceFilter(event.target.value)}
              >
                <option value="all">All prices</option>
                <option value="under25">Under $25</option>
                <option value="25to50">$25–50</option>
                <option value="50to100">$50–100</option>
                <option value="100plus">$100+</option>
              </select>
              {own && (
                <>
                  <label className="flex min-h-10 items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm">
                    <input
                      aria-label="Select all visible items"
                      checked={
                        filtered.length > 0 &&
                        selectedVisible.length === filtered.length
                      }
                      onChange={(event) => {
                        const checked = event.target.checked
                        setSelected((current) =>
                          checked
                            ? [
                                ...new Set([
                                  ...current,
                                  ...filtered.map((gift) => gift.id),
                                ]),
                              ]
                            : current.filter(
                                (id) => !filtered.some((gift) => gift.id === id)
                              )
                        )
                      }}
                      type="checkbox"
                    />
                    Select all
                  </label>
                  <Button
                    disabled={busy || selectedItems.length === 0}
                    onClick={() => void deleteSelected()}
                    type="button"
                    variant="outline"
                  >
                    <Trash2 aria-hidden="true" /> Delete selected (
                    {selectedItems.length})
                  </Button>
                  {!childId && (
                    <Button
                      disabled={busy}
                      onClick={() => void importOriginalList()}
                      type="button"
                      variant="outline"
                    >
                      Import original list
                    </Button>
                  )}
                </>
              )}
            </div>
            {own && (
              <form
                className="mt-3 flex flex-wrap gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  void createList(listName)
                }}
              >
                <Input
                  aria-label="New list name"
                  className="max-w-xs rounded-lg"
                  maxLength={100}
                  onChange={(event) => setListName(event.target.value)}
                  placeholder="Optional extra list, e.g. Kids or Books"
                  value={listName}
                />
                <Button disabled={busy} type="submit">
                  <Plus aria-hidden="true" /> Add extra list
                </Button>
              </form>
            )}
          </details>
          {own && (
            <Sheet open={formOpen} onOpenChange={setFormOpen}>
              <SheetContent
                className="mx-auto max-h-[92dvh] w-full max-w-2xl rounded-t-[2rem] border-0 sm:rounded-t-2xl"
                side="bottom"
              >
                <div
                  aria-hidden="true"
                  className="mx-auto mt-3 h-1.5 w-16 shrink-0 rounded-full bg-border"
                />
                <SheetHeader className="px-5 pt-4 sm:px-7">
                  <SheetTitle className="text-lg font-bold">
                    {editingId ? "Edit item" : "Add an item"}
                  </SheetTitle>
                  <SheetDescription>
                    {formStep === "link" && !editingId
                      ? "Start with a link. We’ll fill in the name, photo, and price when available."
                      : "Check the details and add this item to your list."}
                  </SheetDescription>
                </SheetHeader>
                <form
                  className="grid gap-4 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-7"
                  onSubmit={(event) => {
                    if (formStep === "link" && !editingId) {
                      event.preventDefault()
                      void fetchProductDetails()
                    } else {
                      void saveGift(event)
                    }
                  }}
                >
                  {formStep === "link" && !editingId ? (
                    <>
                      <Input
                        aria-label="Product link"
                        autoFocus
                        className="h-14 rounded-2xl bg-white px-4 text-base"
                        placeholder="Paste a product link"
                        type="url"
                        value={form.url}
                        onChange={(event) => {
                          setForm({ ...form, url: event.target.value })
                          setPreviewData(null)
                          setPreviewStatus("idle")
                        }}
                      />
                      <Button
                        className="h-14 w-full rounded-full text-base"
                        disabled={busy || !form.url.trim()}
                        onClick={() => void fetchProductDetails()}
                        type="button"
                      >
                        {busy ? "Finding details…" : "Paste and fetch details"}
                      </Button>
                      <p className="text-center text-sm text-muted-foreground">
                        or
                      </p>
                      <Button
                        className="h-12 w-full rounded-full"
                        onClick={() => setFormStep("details")}
                        type="button"
                        variant="outline"
                      >
                        Enter details myself
                      </Button>
                      <ol className="mt-2 grid gap-3 text-sm text-muted-foreground">
                        <li className="flex items-center gap-3">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted font-bold text-foreground">
                            1
                          </span>
                          Paste a link from any store
                        </li>
                        <li className="flex items-center gap-3">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted font-bold text-foreground">
                            2
                          </span>
                          Check and adjust what we found
                        </li>
                        <li className="flex items-center gap-3">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted font-bold text-foreground">
                            3
                          </span>
                          Add it to your list
                        </li>
                      </ol>
                    </>
                  ) : (
                    <>
                      {form.url && (
                        <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-white px-4 py-3 text-sm">
                          <span className="min-w-0 flex-1 truncate text-muted-foreground">
                            {form.url}
                          </span>
                          {previewStatus !== "idle" && (
                            <span
                              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${previewStatus === "found" ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}
                            >
                              {previewStatus === "found"
                                ? "Found"
                                : "Add details"}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="grid gap-3 rounded-2xl border border-border bg-white p-3 sm:grid-cols-[7rem_1fr]">
                        {form.image ? (
                          <img
                            alt=""
                            className="size-24 rounded-xl bg-muted object-contain sm:size-28"
                            src={form.image}
                          />
                        ) : (
                          <span className="grid size-24 place-items-center rounded-xl bg-muted text-primary sm:size-28">
                            <GiftIcon aria-hidden="true" className="size-8" />
                          </span>
                        )}
                        <label className="grid gap-1 text-sm font-semibold text-muted-foreground">
                          Name
                          <Input
                            aria-label="Item name"
                            className="h-12 rounded-xl px-3 text-base text-foreground"
                            maxLength={120}
                            placeholder="Item name"
                            required={!form.url.trim()}
                            value={form.title}
                            onChange={(event) =>
                              setForm({ ...form, title: event.target.value })
                            }
                          />
                        </label>
                      </div>
                      <label className="grid gap-1 text-sm font-semibold text-muted-foreground">
                        Price ($)
                        <Input
                          aria-label="Price in dollars"
                          className="h-12 rounded-xl bg-white px-3 text-base"
                          min="0"
                          placeholder="Optional"
                          step="0.01"
                          type="number"
                          value={form.price}
                          onChange={(event) =>
                            setForm({ ...form, price: event.target.value })
                          }
                        />
                      </label>
                      <fieldset className="space-y-2">
                        <legend className="text-sm font-semibold text-muted-foreground">
                          Category
                        </legend>
                        <div className="flex flex-wrap gap-2">
                          {categories.map((category) => (
                            <button
                              aria-pressed={form.category === category.value}
                              className={`rounded-full px-4 py-2 text-sm font-semibold ${form.category === category.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                              key={category.value}
                              onClick={() =>
                                setForm({
                                  ...form,
                                  category: category.value,
                                })
                              }
                              type="button"
                            >
                              {category.label}
                            </button>
                          ))}
                        </div>
                      </fieldset>
                      <label className="grid gap-1 text-sm font-semibold text-muted-foreground">
                        Note
                        <Input
                          aria-label="Description"
                          className="h-12 rounded-xl bg-white px-3 text-base"
                          placeholder="Size, color, anything helpful"
                          value={form.notes}
                          onChange={(event) =>
                            setForm({ ...form, notes: event.target.value })
                          }
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold text-muted-foreground">
                        Image link
                        <Input
                          aria-label="Image link"
                          className="h-11 rounded-xl bg-white px-3"
                          placeholder="Optional image URL"
                          value={form.image}
                          onChange={(event) =>
                            setForm({ ...form, image: event.target.value })
                          }
                        />
                      </label>
                      <div className="flex gap-2 pt-1">
                        <Button
                          className="h-12 flex-1 rounded-full"
                          disabled={busy}
                          type="submit"
                        >
                          {editingId ? "Save changes" : "Add to list"}
                        </Button>
                        <Button
                          className="h-12 rounded-full px-5"
                          onClick={() => setFormOpen(false)}
                          type="button"
                          variant="outline"
                        >
                          Cancel
                        </Button>
                      </div>
                    </>
                  )}
                </form>
              </SheetContent>
            </Sheet>
          )}
          <div className="space-y-3">
            {sortedFiltered.map((gift) => {
              const claim = claims.find((item) => item.gift_id === gift.id)
              const teamUp = teamUps.find((item) => item.gift_id === gift.id)
              const categoryLabel =
                categories.find((category) => category.value === gift.category)
                  ?.label ?? "Want"
              return (
                <article
                  className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-white p-3 shadow-sm sm:gap-4 sm:p-4"
                  key={gift.id}
                >
                  {own && (
                    <input
                      aria-label={`Select ${gift.title}`}
                      checked={selected.includes(gift.id)}
                      className="size-5 shrink-0 accent-primary"
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? [...selected, gift.id]
                            : selected.filter((id) => id !== gift.id)
                        )
                      }
                      type="checkbox"
                    />
                  )}
                  <button
                    className="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4"
                    onClick={() => setDetailId(gift.id)}
                    type="button"
                  >
                    {gift.image_url ? (
                      <img
                        alt=""
                        className="size-16 shrink-0 rounded-2xl bg-muted object-cover sm:size-20"
                        loading="lazy"
                        src={gift.image_url}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid size-16 shrink-0 place-items-center rounded-2xl bg-muted text-primary sm:size-20"
                      >
                        <GiftIcon className="size-7 sm:size-8" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block font-semibold text-foreground sm:text-base">
                        {gift.title}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                          {categoryLabel}
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                          {gift.price === null
                            ? "No price"
                            : `$${Number(gift.price).toFixed(2)}`}
                        </span>
                      </span>
                      {!own && (
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {claim || teamUp ? "Taken care of" : "Available"}
                        </span>
                      )}
                    </span>
                  </button>
                  {own ? (
                    <Button
                      aria-label={`Edit ${gift.title}`}
                      className="size-11 shrink-0 rounded-full"
                      onClick={() => edit(gift)}
                      size="icon"
                      type="button"
                      variant="outline"
                    >
                      <Edit2 aria-hidden="true" className="size-5" />
                    </Button>
                  ) : claim || teamUp ? (
                    <span
                      aria-label="Taken care of"
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-primary"
                    >
                      <Check aria-hidden="true" className="size-5" />
                    </span>
                  ) : null}
                </article>
              )
            })}
            {filtered.length === 0 && (
              <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">
                No items found in this list.
              </p>
            )}
          </div>
          {own && (
            <Button
              className="fixed right-20 bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-30 h-14 rounded-full text-base shadow-lg sm:hidden"
              onClick={openNewGift}
              type="button"
            >
              <Plus aria-hidden="true" /> Add item
            </Button>
          )}
          <Sheet
            open={detailGift !== undefined}
            onOpenChange={(open) => {
              if (!open) setDetailId(null)
            }}
          >
            <SheetContent className="overflow-y-auto">
              {detailGift && (
                <>
                  <SheetHeader>
                    <SheetTitle>{detailGift.title}</SheetTitle>
                    <SheetDescription>
                      {
                        categories.find((c) => c.value === detailGift.category)
                          ?.label
                      }
                      {detailGift.store ? ` · ${detailGift.store}` : ""}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="space-y-4 px-4 pb-4 text-sm">
                    {detailGift.image_url ? (
                      <img
                        alt=""
                        className="max-h-64 w-full rounded-lg object-contain"
                        src={detailGift.image_url}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-40 w-full place-items-center rounded-lg bg-accent-red/10 text-accent-red"
                      >
                        <GiftIcon className="size-12" />
                      </span>
                    )}
                    <p className="text-lg font-semibold">
                      {detailGift.price === null
                        ? "No price listed"
                        : `$${Number(detailGift.price).toFixed(2)}`}
                    </p>
                    {detailGift.notes && (
                      <p className="whitespace-pre-line">{detailGift.notes}</p>
                    )}
                    {detailGift.url && (
                      <a
                        className="inline-flex items-center gap-1 text-accent-red underline"
                        href={detailGift.url}
                        rel="noreferrer"
                        target="_blank"
                      >
                        <ExternalLink className="size-4" /> View item
                      </a>
                    )}
                    {own ? (
                      <Button
                        onClick={() => {
                          setDetailId(null)
                          edit(detailGift)
                        }}
                        type="button"
                        variant="outline"
                      >
                        Edit item
                      </Button>
                    ) : (
                      renderClaimActions(detailGift)
                    )}
                  </div>
                </>
              )}
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  )
}
