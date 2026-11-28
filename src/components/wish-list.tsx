import { useState, type FormEvent } from "react"
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import {
  Check,
  ExternalLink,
  Gift as GiftIcon,
  Plus,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { gifts as originalWishList } from "@/data/gifts"
import type { Database, GiftCategory } from "@/lib/database.types"
import { fetchLinkPreview } from "@/lib/link-preview"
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

const fieldLabel = "text-sm font-medium"
const fieldInput =
  "h-11 rounded-lg bg-white px-3 text-sm placeholder:text-sm md:text-sm"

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

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
})
const column = createColumnHelper<typeof features, Gift>()
const columns = column.columns([
  column.accessor("title", { header: "Item" }),
  column.accessor("notes", { header: "Description" }),
  column.accessor("category", { header: "Category" }),
  column.accessor("price", { header: "Price" }),
])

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
  const own = ownerId === userId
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
  const table = useTable({
    features,
    columns,
    data: filtered,
    getRowId: (row) => row.id,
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
          owner_id: userId,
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
        setFormOpen(true)
      }
      notifySuccess("List created. Add your first item.")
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
        !editingId && url ? await fetchLinkPreview(client, url) : null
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
            .eq("owner_id", userId)
            .eq("list_id", selectedList.id)
        : await client.from("gifts").insert({
            ...values,
            family_id: familyId,
            owner_id: userId,
            list_id: selectedList.id,
          })
      if (result.error) throw new Error(result.error.message)
      setForm(blankGift)
      setEditingId(null)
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
        .eq("owner_id", userId)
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
          owner_id: userId,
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
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="List"
              id="wish-list-select"
              className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-white px-3 text-sm sm:flex-none"
              value={selectedList.id}
              onChange={(event) => {
                setListId(event.target.value)
                setSelected([])
                setFormOpen(false)
                setEditingId(null)
              }}
            >
              {ownerLists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>
            {own && (
              <Button
                onClick={() => {
                  setEditingId(null)
                  setForm(blankGift)
                  setFormOpen(true)
                }}
                type="button"
              >
                <Plus aria-hidden="true" /> Add item
              </Button>
            )}
            <Input
              aria-label="Search items"
              className="w-full rounded-lg sm:max-w-xs sm:flex-1"
              placeholder="Search items..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Tabs
            className="overflow-x-auto"
            onValueChange={(value) => setCategoryFilter(String(value))}
            value={categoryFilter}
          >
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="all">All</TabsTrigger>
              {categories.map((category) => (
                <TabsTrigger key={category.value} value={category.value}>
                  {category.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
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
          {own && formOpen && (
            <form
              className="grid gap-4 rounded-xl bg-muted p-4 sm:grid-cols-2 sm:p-5"
              onSubmit={(event) => void saveGift(event)}
            >
              <label className="grid gap-1.5 sm:col-span-2">
                <span className={fieldLabel}>Product link</span>
                <Input
                  className={fieldInput}
                  placeholder="Paste a link to auto-fill"
                  type="url"
                  value={form.url}
                  onChange={(event) =>
                    setForm({ ...form, url: event.target.value })
                  }
                />
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className={fieldLabel}>Item name</span>
                <Input
                  className={fieldInput}
                  maxLength={120}
                  placeholder="Needed if no link"
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                />
              </label>
              <label className="grid gap-1.5">
                <span className={fieldLabel}>Price (optional)</span>
                <Input
                  className={fieldInput}
                  min="0"
                  placeholder="$0.00"
                  step="0.01"
                  type="number"
                  value={form.price}
                  onChange={(event) =>
                    setForm({ ...form, price: event.target.value })
                  }
                />
              </label>
              <label className="grid gap-1.5">
                <span className={fieldLabel}>Category</span>
                <select
                  className="h-11 rounded-lg border border-border bg-white px-3 text-sm"
                  value={form.category}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      category: event.target.value as GiftCategory,
                    })
                  }
                >
                  {categories.map((category) => (
                    <option key={category.value} value={category.value}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className={fieldLabel}>Image link (optional)</span>
                <Input
                  className={fieldInput}
                  placeholder="Auto-filled from link"
                  value={form.image}
                  onChange={(event) =>
                    setForm({ ...form, image: event.target.value })
                  }
                />
              </label>
              <label className="grid gap-1.5 sm:col-span-2">
                <span className={fieldLabel}>Notes (optional)</span>
                <textarea
                  className="min-h-20 rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none placeholder:text-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
                  placeholder="Size, color, or details"
                  value={form.notes}
                  onChange={(event) =>
                    setForm({ ...form, notes: event.target.value })
                  }
                />
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <Button disabled={busy} size="lg" type="submit">
                  {editingId ? "Save changes" : "Add to list"}
                </Button>
                <Button
                  onClick={() => setFormOpen(false)}
                  size="lg"
                  type="button"
                  variant="outline"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
          <div className="rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  {own && (
                    <TableHead>
                      <input
                        aria-label="Select all visible items"
                        type="checkbox"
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
                                  (id) =>
                                    !filtered.some((gift) => gift.id === id)
                                )
                          )
                        }}
                      />
                    </TableHead>
                  )}
                  {table.getHeaderGroups().flatMap((group) =>
                    group.headers.map((header) => (
                      <TableHead
                        className={
                          header.id === "title" || header.id === "price"
                            ? undefined
                            : "hidden sm:table-cell"
                        }
                        key={header.id}
                      >
                        <button
                          className="font-semibold"
                          onClick={header.column.getToggleSortingHandler()}
                          type="button"
                        >
                          <table.FlexRender header={header} />{" "}
                          {header.column.getIsSorted() === "asc"
                            ? "↑"
                            : header.column.getIsSorted() === "desc"
                              ? "↓"
                              : ""}
                        </button>
                      </TableHead>
                    ))
                  )}
                  <TableHead>{own ? "Actions" : "Status"}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => {
                  const gift = row.original
                  const claim = claims.find((item) => item.gift_id === gift.id)
                  const teamUp = teamUps.find(
                    (item) => item.gift_id === gift.id
                  )
                  return (
                    <TableRow
                      className="cursor-pointer"
                      key={row.id}
                      onClick={(event) => {
                        if (
                          (event.target as HTMLElement).closest(
                            "a,button,input"
                          )
                        )
                          return
                        setDetailId(gift.id)
                      }}
                    >
                      {own && (
                        <TableCell>
                          <input
                            aria-label={`Select ${gift.title}`}
                            type="checkbox"
                            checked={selected.includes(gift.id)}
                            onChange={(event) =>
                              setSelected(
                                event.target.checked
                                  ? [...selected, gift.id]
                                  : selected.filter((id) => id !== gift.id)
                              )
                            }
                          />
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {gift.image_url ? (
                            <img
                              alt=""
                              className="size-12 rounded-md object-cover"
                              src={gift.image_url}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="grid size-12 shrink-0 place-items-center rounded-md bg-accent-red/10 text-accent-red"
                            >
                              <GiftIcon className="size-6" />
                            </span>
                          )}
                          <div className="max-w-48 font-semibold whitespace-normal">
                            {gift.title}
                            <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                              {
                                categories.find(
                                  (category) => category.value === gift.category
                                )?.label
                              }
                            </span>
                            {gift.url && (
                              <a
                                aria-label={`View ${gift.title}`}
                                className="ml-1 inline-block text-accent-red"
                                href={gift.url}
                                rel="noreferrer"
                                target="_blank"
                              >
                                <ExternalLink className="size-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden max-w-56 whitespace-normal sm:table-cell">
                        {gift.notes || "—"}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {
                          categories.find(
                            (category) => category.value === gift.category
                          )?.label
                        }
                      </TableCell>
                      <TableCell>
                        {gift.price === null
                          ? "—"
                          : `$${Number(gift.price).toFixed(2)}`}
                      </TableCell>
                      <TableCell>
                        {own ? (
                          <Button
                            onClick={() => edit(gift)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Edit
                          </Button>
                        ) : claim || teamUp ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs font-semibold">
                            <Check aria-hidden="true" className="size-3" />
                            Taken care of
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Available
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            {filtered.length === 0 && (
              <p className="p-5 text-sm text-muted-foreground">
                No items found in this list.
              </p>
            )}
          </div>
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
                    <SheetTitle className="text-base">Item details</SheetTitle>
                    <SheetDescription className="sr-only">
                      Details for {detailGift.title}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="space-y-5 px-4 pb-5 text-sm">
                    {detailGift.image_url ? (
                      <img
                        alt=""
                        className="h-48 w-full rounded-xl bg-muted object-contain"
                        src={detailGift.image_url}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-48 w-full place-items-center rounded-xl bg-accent-red/10 text-accent-red"
                      >
                        <GiftIcon className="size-12" />
                      </span>
                    )}
                    <dl className="space-y-4 text-right">
                      {[
                        ["Name", detailGift.title],
                        [
                          "Price",
                          detailGift.price === null
                            ? "Not listed"
                            : `$${Number(detailGift.price).toFixed(2)}`,
                        ],
                        [
                          "Category",
                          categories.find(
                            (c) => c.value === detailGift.category
                          )?.label,
                        ],
                        ["Store", detailGift.store],
                        ["Description", detailGift.notes],
                      ]
                        .filter(([, value]) => value)
                        .map(([label, value]) => (
                          <div
                            className="border-b border-border pb-3"
                            key={label}
                          >
                            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                              {label}
                            </dt>
                            <dd className="mt-0.5 text-sm font-medium whitespace-pre-line">
                              {value}
                            </dd>
                          </div>
                        ))}
                    </dl>
                    {detailGift.url && (
                      <Button
                        className="w-full"
                        nativeButton={false}
                        render={
                          <a
                            href={detailGift.url}
                            rel="noreferrer"
                            target="_blank"
                          />
                        }
                        size="lg"
                        variant="outline"
                      >
                        <ExternalLink aria-hidden="true" /> View on{" "}
                        {detailGift.store ?? "website"}
                      </Button>
                    )}
                    {own ? (
                      <Button
                        className="w-full"
                        onClick={() => {
                          setDetailId(null)
                          edit(detailGift)
                        }}
                        size="lg"
                        type="button"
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
