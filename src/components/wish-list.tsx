import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  Download,
  Edit2,
  ExternalLink,
  SlidersHorizontal,
  Gift as GiftIcon,
  LayoutGrid,
  List as ListIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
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
import type {
  Database,
  GiftCategory,
  ProductCategory,
} from "@/lib/database.types"
import { fetchLinkPreview } from "@/lib/link-preview"
import type { LinkPreview } from "@/lib/link-preview"
import { notifyError, notifyInfo, notifySuccess } from "@/lib/notifications"
import type { GiftElfSupabaseClient } from "@/lib/supabase"

type Gift = Database["public"]["Tables"]["gifts"]["Row"]
type List = Database["public"]["Tables"]["wish_lists"]["Row"]
type CustomCategory = Database["public"]["Tables"]["wish_list_categories"]["Row"]
type Claim = Database["public"]["Tables"]["claims"]["Row"]
type TeamUp = Database["public"]["Tables"]["team_ups"]["Row"]

type Props = {
  client: GiftElfSupabaseClient
  familyId: string
  familyYear: number
  favoriteItems: string[]
  thingsTheyLike: string[]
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
  store: string
  image: string
  price: string
  category: GiftCategory
  topicCategory: string
  notes: string
}

type PdfReviewItem = {
  title: string
  price: string
  selected: boolean
}

const blankGift: GiftForm = {
  title: "",
  url: "",
  store: "",
  image: "",
  price: "",
  category: "want",
  topicCategory: "",
  notes: "",
}

const categories: { value: GiftCategory; label: string }[] = [
  { value: "want", label: "Wants" },
  { value: "need", label: "Needs" },
  { value: "gift_card", label: "Gift cards" },
  { value: "nice_to_have", label: "Nice-to-have" },
]

const priceFilters = [
  { value: "all", label: "Any" },
  { value: "under25", label: "Under $25" },
  { value: "25to50", label: "$25–50" },
  { value: "50to100", label: "$50–100" },
  { value: "100plus", label: "$100+" },
] as const

const sortOptions = [
  { value: "newest", label: "Newest" },
  { value: "price", label: "Price" },
  { value: "name", label: "Name" },
] as const

const productCategories: { value: ProductCategory; label: string }[] = [
  { value: "technology", label: "Tech" },
  { value: "books", label: "Books" },
  { value: "toys_games", label: "Toys & Games" },
  { value: "clothing", label: "Clothing" },
  { value: "home", label: "Home" },
  { value: "beauty", label: "Beauty & Personal Care" },
  { value: "sports_outdoors", label: "Sports & Outdoors" },
  { value: "food_drink", label: "Food & Drink" },
  { value: "experiences", label: "Experiences" },
  { value: "gift_cards", label: "Gift Cards" },
  { value: "other", label: "Other" },
]

const productCategoryPatterns: [ProductCategory, RegExp][] = [
  ["gift_cards", /\bgift\s*cards?\b/i],
  ["books", /\b(book|novel|manga|comic|journal|notebook)\b/i],
  [
    "technology",
    /\b(headphones?|laptops?|computers?|phones?|tablets?|ipad|iphone|camera|monitor|keyboard|mouse|charger|speakers?|televisions?|tv|console|video games?|gaming)\b/i,
  ],
  [
    "toys_games",
    /\b(toys?|lego|games?|puzzles?|dolls?|plush|stuffed animals?|action figures?)\b/i,
  ],
  [
    "clothing",
    /\b(clothing|apparel|shirts?|pants|jeans|socks|shoes|sneakers|jackets?|coats|hats|jewelry|accessories)\b/i,
  ],
  [
    "beauty",
    /\b(skincare|makeup|cosmetics|perfume|fragrance|haircare|grooming)\b/i,
  ],
  [
    "sports_outdoors",
    /\b(sports?|fitness|exercise|camping|hiking|bikes?|bicycles|outdoors?)\b/i,
  ],
  [
    "food_drink",
    /\b(coffee|tea|chocolate|snacks?|food|drink|beverages?)\b/i,
  ],
  [
    "experiences",
    /\b(tickets?|concerts?|classes|lessons|museum|adventure|experience)\b/i,
  ],
  [
    "home",
    /\b(kitchen|home|decor|candles?|bedding|furniture|cookware|blankets?)\b/i,
  ],
]

function suggestProductCategory(title: string, store: string | null) {
  const searchText = `${title} ${store ?? ""}`
  return (
    productCategoryPatterns.find(([, pattern]) => pattern.test(searchText))?.[0] ??
    "other"
  )
}

function productCategoryLabel(
  value: string,
  customCategories: CustomCategory[]
) {
  if (value.startsWith("custom:")) {
    const category = customCategories.find(
      (item) => item.id === value.slice("custom:".length)
    )
    return category?.name ?? "Other"
  }
  return (
    productCategories.find((category) => category.value === value)?.label ??
    "Other"
  )
}

function giftTypeLabel(category: GiftCategory) {
  return categories.find((item) => item.value === category)?.label ?? "Want"
}

function productCategoryValue(gift: Gift) {
  return gift.custom_category_id
    ? `custom:${gift.custom_category_id}`
    : (gift.topic_category ?? suggestProductCategory(gift.title, gift.store))
}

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

function storeFromUrl(value: string) {
  const url = webUrl(value)
  if (!url) return ""
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  if (
    host === "amzn.to" ||
    host === "amzn.eu" ||
    /(^|\.)amazon\.(com|ca|co\.uk|de|fr|es|it|co\.jp|com\.au)$/.test(host)
  )
    return "Amazon"

  const stores: [string, string][] = [
    ["walmart.com", "Walmart"],
    ["target.com", "Target"],
    ["bestbuy.com", "Best Buy"],
    ["ebay.com", "eBay"],
    ["etsy.com", "Etsy"],
    ["wayfair.com", "Wayfair"],
    ["costco.com", "Costco"],
    ["homedepot.com", "Home Depot"],
    ["lowes.com", "Lowe’s"],
  ]
  const match = stores.find(
    ([domain]) => host === domain || host.endsWith(`.${domain}`)
  )
  return match?.[1] ?? host
}

function storeDomain(value: string) {
  const url = webUrl(value)
  return url ? new URL(url).hostname.toLowerCase().replace(/^www\./, "") : ""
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
  favoriteItems,
  thingsTheyLike,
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
  const [renameListOpen, setRenameListOpen] = useState(false)
  const [renameListName, setRenameListName] = useState("")
  const [createListOpen, setCreateListOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [productCategoryFilter, setProductCategoryFilter] = useState("all")
  const [priceFilter, setPriceFilter] = useState("all")
  const [categoryState, setCategoryState] = useState<{
    listId: string
    categories: CustomCategory[]
  }>({ listId: "", categories: [] })
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState("")
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  )
  const [editingCategoryName, setEditingCategoryName] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [selectionMode, setSelectionMode] = useState(false)
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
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
  const [pdfReviewOpen, setPdfReviewOpen] = useState(false)
  const [pdfReviewItems, setPdfReviewItems] = useState<PdfReviewItem[]>([])
  const [pdfReviewStore, setPdfReviewStore] = useState("")
  const [purchaseGiftId, setPurchaseGiftId] = useState<string | null>(null)
  const [purchaseProof, setPurchaseProof] = useState("")

  useEffect(() => {
    let active = true
    if (!currentListId) return

    function loadCategories() {
      void client
        .from("wish_list_categories")
        .select("*")
        .eq("list_id", currentListId)
        .order("name")
        .then(({ data, error }) => {
          if (!active) return
          if (error) {
            notifyError(error.message)
            return
          }
          setCategoryState({ listId: currentListId, categories: data ?? [] })
        })
    }

    loadCategories()
    const channel = client
      .channel(`wish-list-categories-${currentListId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "wish_list_categories",
        },
        loadCategories
      )
      .subscribe()

    return () => {
      active = false
      void client.removeChannel(channel)
    }
  }, [client, currentListId])

  const customCategories =
    categoryState.listId === currentListId ? categoryState.categories : []
  const term = search.trim().toLowerCase()
  const listGifts = gifts.filter(
    (gift) => gift.list_id === currentListId && gift.owner_id === ownerId
  )
  const listGiftCount = listGifts.length
  const productCategoryCounts = new Map<string, number>()
  listGifts.forEach((gift) => {
    const value = productCategoryValue(gift)
    productCategoryCounts.set(value, (productCategoryCounts.get(value) ?? 0) + 1)
  })
  const availableProductCategories = [
    ...productCategories.map((category) => ({
      value: category.value,
      label: category.label,
    })),
    ...customCategories.map((category) => ({
      value: `custom:${category.id}`,
      label: category.name,
    })),
  ].filter(
    (category) =>
      productCategoryCounts.has(category.value) ||
      productCategoryFilter === category.value
  )
  const filtered = gifts.filter(
    (gift) =>
      gift.list_id === currentListId &&
      gift.owner_id === ownerId &&
      (categoryFilter === "all" || gift.category === categoryFilter) &&
      (productCategoryFilter === "all" ||
        productCategoryValue(gift) === productCategoryFilter) &&
      (priceFilter === "all" ||
        (gift.price !== null &&
          (priceFilter === "under25"
            ? gift.price < 25
            : priceFilter === "25to50"
              ? gift.price >= 25 && gift.price < 50
              : priceFilter === "50to100"
                ? gift.price >= 50 && gift.price < 100
                : gift.price >= 100))) &&
      [
        gift.title,
        gift.notes,
        gift.category,
        gift.store,
        productCategoryLabel(productCategoryValue(gift), customCategories),
      ].some((value) => value?.toLowerCase().includes(term))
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
  const detailProductCategory = detailGift
    ? productCategoryLabel(productCategoryValue(detailGift), customCategories)
    : null
  const detailGiftType = detailGift ? giftTypeLabel(detailGift.category) : null
  const selectedVisible = filtered.filter((gift) => selected.includes(gift.id))
  const selectedItems = gifts.filter(
    (gift) => gift.list_id === currentListId && selected.includes(gift.id)
  )
  const activeFilterCount =
    Number(categoryFilter !== "all") +
    Number(priceFilter !== "all") +
    Number(sortOrder !== "newest")

  function resetFilters() {
    setCategoryFilter("all")
    setPriceFilter("all")
    setSortOrder("newest")
  }

  function report(error: unknown) {
    notifyError(
      error instanceof Error
        ? error.message
        : "Something went wrong. Try again."
    )
  }

  function categoryNameInUse(name: string, exceptId?: string) {
    const normalized = name.trim().toLocaleLowerCase()
    return (
      productCategories.some(
        (category) => category.label.toLocaleLowerCase() === normalized
      ) ||
      customCategories.some(
        (category) =>
          category.id !== exceptId &&
          category.name.trim().toLocaleLowerCase() === normalized
      )
    )
  }

  async function addCustomCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedList) return
    const name = newCategoryName.trim()
    if (!name) {
      notifyError("Enter a category name.")
      return
    }
    if (name.length > 40) {
      notifyError("Category names must be 40 characters or fewer.")
      return
    }
    if (categoryNameInUse(name)) {
      notifyError("That category already exists in this list.")
      return
    }

    setBusy(true)
    try {
      const { data, error } = await client
        .from("wish_list_categories")
        .insert({
          list_id: selectedList.id,
          family_id: familyId,
          owner_id: ownerId,
          name,
        })
        .select("*")
        .single()
      if (error) throw new Error(error.message)
      setCategoryState((current) => ({
        listId: selectedList.id,
        categories: [
          ...(current.listId === selectedList.id ? current.categories : []),
          data,
        ].sort((a, b) => a.name.localeCompare(b.name)),
      }))
      setNewCategoryName("")
      notifySuccess(`Added “${name}” category.`)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  async function renameCustomCategory(category: CustomCategory) {
    if (!selectedList) return
    const name = editingCategoryName.trim()
    if (!name) {
      notifyError("Enter a category name.")
      return
    }
    if (name.length > 40) {
      notifyError("Category names must be 40 characters or fewer.")
      return
    }
    if (categoryNameInUse(name, category.id)) {
      notifyError("That category already exists in this list.")
      return
    }

    setBusy(true)
    try {
      const { data, error } = await client
        .from("wish_list_categories")
        .update({ name })
        .eq("id", category.id)
        .eq("list_id", selectedList.id)
        .select("*")
        .single()
      if (error) throw new Error(error.message)
      setCategoryState((current) => ({
        listId: selectedList.id,
        categories: (
          current.listId === selectedList.id ? current.categories : []
        )
          .map((item) => (item.id === data.id ? data : item))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }))
      setEditingCategoryId(null)
      setEditingCategoryName("")
      notifySuccess("Category renamed.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  async function deleteCustomCategory(category: CustomCategory) {
    if (!selectedList) return
    if (
      !window.confirm(
        `Delete “${category.name}”? Items in this category will return to automatic categorization.`
      )
    )
      return

    setBusy(true)
    try {
      const { error } = await client
        .from("wish_list_categories")
        .delete()
        .eq("id", category.id)
        .eq("list_id", selectedList.id)
        .select("id")
        .single()
      if (error) throw new Error(error.message)

      setCategoryState((current) => ({
        listId: selectedList.id,
        categories:
          current.listId === selectedList.id
            ? current.categories.filter((item) => item.id !== category.id)
            : [],
      }))
      if (productCategoryFilter === `custom:${category.id}`)
        setProductCategoryFilter("all")
      setEditingCategoryId(null)
      setEditingCategoryName("")
      await refresh()
      notifySuccess(`Deleted “${category.name}” category.`)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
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
      setProductCategoryFilter("all")
      setListName("")
      setCreateListOpen(false)
      setRenameListOpen(false)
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

  async function renameSelectedList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedList) return
    const name = renameListName.trim()
    if (!name) {
      notifyError("Enter a list name.")
      return
    }
    if (
      name.length > 100 ||
      ownerLists.some(
        (list) =>
          list.id !== selectedList.id &&
          list.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
      )
    ) {
      notifyError(
        name.length > 100
          ? "List names must be 100 characters or fewer."
          : "You already have a list with that name."
      )
      return
    }

    setBusy(true)
    try {
      const { error } = await client
        .from("wish_lists")
        .update({ name })
        .eq("id", selectedList.id)
        .eq("owner_id", ownerId)
        .select("id")
        .single()
      if (error) throw new Error(error.message)
      setRenameListOpen(false)
      setRenameListName("")
      await refresh()
      notifySuccess("List name updated.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  function openNewGift(topicCategory = "") {
    setEditingId(null)
    setForm({ ...blankGift, topicCategory })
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
        store: current.store || storeFromUrl(url),
        image: preview.image ?? current.image,
        price:
          preview.price === null ? current.price : preview.price.toString(),
        notes: preview.description ?? current.notes,
      }))
      setPreviewStatus(
        preview.title ||
          preview.image ||
          preview.description ||
          preview.price !== null
          ? "found"
          : "unavailable"
      )
      setFormStep("details")
      if (
        !preview.title &&
        !preview.image &&
        !preview.description &&
        preview.price === null
      ) {
        notifyInfo(
          "This store didn’t share product details. You can still add them yourself."
        )
      }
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
      const preview = previewData
      const title =
        form.title.trim() ||
        preview?.title ||
        (url ? new URL(url).hostname : "")
      if (!title) throw new Error("Add an item name or product link.")
      const selectedProductCategory = productCategories.find(
        (category) => category.value === form.topicCategory
      )
      const selectedCustomCategory = customCategories.find(
        (category) => `custom:${category.id}` === form.topicCategory
      )
      if (
        form.topicCategory &&
        !selectedProductCategory &&
        !selectedCustomCategory
      ) {
        throw new Error("Choose a product category available in this list.")
      }
      const values = {
        title,
        url,
        image_url:
          image ||
          (form.image.startsWith("/img/") ? form.image : null) ||
          preview?.image ||
          null,
        store: form.store.trim() || (url ? storeFromUrl(url) : null),
        price: price ?? preview?.price ?? null,
        category: form.category,
        topic_category: selectedProductCategory?.value ?? null,
        custom_category_id: selectedCustomCategory?.id ?? null,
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

  async function deleteGift(gift: Gift) {
    if (!selectedList || !own) return
    if (
      !window.confirm(
        `Delete “${gift.title}” from this list? Any claims or team-ups for it will also be removed.`
      )
    ) {
      return
    }

    setBusy(true)
    try {
      const { error } = await client
        .from("gifts")
        .delete()
        .eq("id", gift.id)
        .eq("owner_id", ownerId)
        .eq("list_id", selectedList.id)
      if (error) throw new Error(error.message)
      setDetailId(null)
      setSelected((current) => current.filter((id) => id !== gift.id))
      await refresh()
      notifySuccess("Item deleted.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  function exportListCsv() {
    if (!selectedList) return
    const listGifts = gifts.filter(
      (gift) => gift.list_id === selectedList.id && gift.owner_id === ownerId
    )
    if (listGifts.length === 0) {
      notifyInfo("Add an item before exporting this list.")
      return
    }

    try {
      const escapeCsv = (value: string | number | null) =>
        `"${String(value ?? "").replace(/"/g, '""')}"`
      const rows = [
        ["Name", "URL", "Price", "Image URL", "Category", "Notes", "Store"],
        ...listGifts.map((gift) => [
          gift.title,
          gift.url,
          gift.price?.toFixed(2) ?? null,
          gift.image_url,
          categories.find((category) => category.value === gift.category)
            ?.label ?? gift.category,
          gift.notes,
          gift.store,
        ]),
      ]
      const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n")
      const blob = new Blob(["\uFEFF", csv], {
        type: "text/csv;charset=utf-8",
      })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = downloadUrl
      link.download = `${selectedList.name.replace(/[^A-Za-z0-9._-]+/g, "-") || "gift-list"}.csv`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      notifySuccess(`Downloaded ${listGifts.length} items as CSV.`)
      setActionsOpen(false)
    } catch (error) {
      report(error)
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
          store: storeFromUrl(gift.link) || null,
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

  async function importSpreadsheet(file: File) {
    if (!selectedList) return
    if (file.size > 10 * 1024 * 1024) {
      notifyError("Choose a spreadsheet smaller than 10 MB.")
      if (importInputRef.current) importInputRef.current.value = ""
      return
    }
    setBusy(true)
    try {
      const XLSX = await import("@e965/xlsx")
      const workbook = XLSX.read(await file.arrayBuffer(), {
        type: "array",
      })
      const worksheet = workbook.Sheets[workbook.SheetNames[0]]
      if (!worksheet)
        throw new Error("The spreadsheet doesn’t contain a sheet.")

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        worksheet,
        { defval: "" }
      )
      if (rows.length > 1000) {
        throw new Error("Import up to 1,000 rows at a time.")
      }
      const normalizeHeader = (value: string) =>
        value.toLowerCase().replace(/[^a-z0-9]/g, "")
      const aliases = {
        title: ["title", "name", "item", "itemname", "product", "productname"],
        url: ["url", "link", "itemurl", "producturl", "productlink"],
        store: ["store", "retailer", "merchant", "shop"],
        price: ["price", "itemprice", "productprice", "listprice"],
        image: ["image", "imageurl", "picture", "pictureurl", "photo"],
        category: ["category", "type", "priority"],
        notes: [
          "notes",
          "note",
          "comment",
          "comments",
          "description",
          "details",
        ],
      }
      const existing = new Set(
        gifts
          .filter((gift) => gift.list_id === selectedList.id)
          .map((gift) => gift.title.trim().toLowerCase())
      )
      const additions = rows.flatMap((row) => {
        const cells = new Map(
          Object.entries(row).map(([key, value]) => [
            normalizeHeader(key),
            String(value ?? "").trim(),
          ])
        )
        const valueFor = (field: keyof typeof aliases) => {
          for (const alias of aliases[field]) {
            const value = cells.get(alias)
            if (value) return value
          }
          return ""
        }
        const rawUrl = valueFor("url")
        const url = webUrl(rawUrl)
        const title =
          valueFor("title") ||
          (url ? new URL(url).hostname.replace(/^www\./, "") : "")
        if (!title || existing.has(title.toLowerCase())) return []

        const rawPrice = valueFor("price")
        const parsedPrice = Number(rawPrice.replace(/[^\d.-]/g, ""))
        const rawImage = valueFor("image")
        const image = webUrl(rawImage)
        const category = valueFor("category")
        existing.add(title.toLowerCase())
        return [
          {
            family_id: familyId,
            owner_id: ownerId,
            list_id: selectedList.id,
            title: title.slice(0, 120),
            url,
            store: valueFor("store") || storeFromUrl(rawUrl) || null,
            price:
              rawPrice && Number.isFinite(parsedPrice) && parsedPrice >= 0
                ? parsedPrice
                : null,
            category: categoryFromLegacy(category),
            image_url:
              image ||
              (/^\/img\/[A-Za-z0-9_.-]+$/.test(rawImage) ? rawImage : null),
            notes: valueFor("notes").slice(0, 500) || null,
          },
        ]
      })
      if (additions.length === 0) {
        notifyInfo(
          "No new items found. Check the column headers and try again."
        )
        return
      }
      if (
        !window.confirm(
          `Import ${additions.length} item(s) from “${file.name}” into “${selectedList.name}”?`
        )
      ) {
        return
      }
      const { error } = await client.from("gifts").insert(additions)
      if (error) throw new Error(error.message)
      await refresh()
      notifySuccess(`Imported ${additions.length} items from your spreadsheet.`)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
      if (importInputRef.current) importInputRef.current.value = ""
    }
  }

  async function importPdf(file: File) {
    if (!selectedList) return
    if (file.size > 10 * 1024 * 1024) {
      notifyError("Choose a PDF smaller than 10 MB.")
      if (pdfInputRef.current) pdfInputRef.current.value = ""
      return
    }

    setBusy(true)
    try {
      const { readPdfWishlist } = await import("@/lib/pdf-wishlist")
      const parsed = await readPdfWishlist(file)
      const existing = new Set(
        gifts
          .filter((gift) => gift.list_id === selectedList.id)
          .map((gift) => gift.title.trim().toLowerCase())
      )
      const seen = new Set<string>()
      const reviewItems = parsed.items.flatMap((item) => {
        const title = item.title.trim()
        const normalized = title.toLowerCase()
        if (!title || existing.has(normalized) || seen.has(normalized)) return []
        seen.add(normalized)
        return [
          {
            title,
            price: item.price === null ? "" : item.price.toFixed(2),
            selected: true,
          },
        ]
      })
      if (reviewItems.length === 0) {
        notifyInfo(
          parsed.items.length
            ? "All items in this PDF are already on the list."
            : "No product rows were found. This importer works with text-based wishlist PDFs."
        )
        return
      }

      setPdfReviewStore(
        /amazon/i.test(`${file.name}\n${parsed.text}`) ? "Amazon" : ""
      )
      setPdfReviewItems(reviewItems)
      setPdfReviewOpen(true)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
      if (pdfInputRef.current) pdfInputRef.current.value = ""
    }
  }

  async function savePdfImport() {
    if (!selectedList) return
    const chosen = pdfReviewItems.filter((item) => item.selected)
    if (chosen.length === 0) {
      notifyError("Select at least one item to import.")
      return
    }

    for (const item of chosen) {
      const title = item.title.trim()
      const price = item.price.trim() ? Number(item.price) : null
      if (!title) {
        notifyError("Every selected item needs a name.")
        return
      }
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        notifyError(`Enter a valid price for “${title}”.`)
        return
      }
    }

    const additions = chosen.map((item) => {
      const title = item.title.trim()
      const price = item.price.trim() ? Number(item.price) : null
      return {
        family_id: familyId,
        owner_id: ownerId,
        list_id: selectedList.id,
        title: title.slice(0, 120),
        url: null,
        image_url: null,
        store: pdfReviewStore.trim() || null,
        price,
        category: "want" as const,
        notes: null,
      }
    })

    setBusy(true)
    try {
      const { error } = await client.from("gifts").insert(additions)
      if (error) throw new Error(error.message)
      setPdfReviewOpen(false)
      setPdfReviewItems([])
      setPdfReviewStore("")
      await refresh()
      notifySuccess(`Imported ${additions.length} items from the PDF.`)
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
      store: gift.store ?? storeFromUrl(gift.url ?? ""),
      image: gift.image_url ?? "",
      price: gift.price?.toString() ?? "",
      category: gift.category,
      topicCategory: gift.custom_category_id
        ? `custom:${gift.custom_category_id}`
        : (gift.topic_category ?? ""),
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
    <div className="space-y-5 pb-20 sm:pb-0">
      {!selectedList ? (
        <div className="rounded-3xl border border-border bg-white p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-muted text-primary">
            <GiftIcon aria-hidden="true" className="size-8" />
          </span>
          <h3 className="text-xl font-bold text-foreground">
            {own ? "Start your wish list" : "No wish list yet"}
          </h3>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            {own
              ? `Create a ${familyYear} list, then save gift ideas by link or add the details yourself.`
              : "No lists have been created yet."}
          </p>
          {own && (
            <Button
              className="mt-5 h-12 w-full rounded-full sm:w-auto"
              disabled={busy}
              onClick={() => void createList(`${familyYear} Wish List`, true)}
              type="button"
            >
              <Plus aria-hidden="true" /> Create my list
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1">
                <h2 className="truncate text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                  {selectedList.name}
                </h2>
                {own && (
                  <Button
                    aria-expanded={renameListOpen}
                    aria-label={`Rename ${selectedList.name}`}
                    className="size-8 shrink-0 rounded-full"
                    onClick={() => {
                      setRenameListName(selectedList.name)
                      setRenameListOpen((open) => !open)
                      setCreateListOpen(false)
                    }}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Edit2 aria-hidden="true" className="size-4" />
                  </Button>
                )}
              </div>
              {(favoriteItems.length > 0 || thingsTheyLike.length > 0) && (
                <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                  {favoriteItems.length > 0 && (
                    <span>
                      <strong className="font-semibold text-foreground">
                        Favorites
                      </strong>{" "}
                      {favoriteItems.join(" · ")}
                    </span>
                  )}
                  {thingsTheyLike.length > 0 && (
                    <span>
                      <strong className="font-semibold text-foreground">
                        Likes
                      </strong>{" "}
                      {thingsTheyLike.join(" · ")}
                    </span>
                  )}
                </p>
              )}
            </div>
            {own && (
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  aria-expanded={createListOpen}
                  className="hidden h-10 rounded-full px-3 text-xs sm:inline-flex sm:px-4"
                  onClick={() => {
                    setCreateListOpen((open) => !open)
                    setRenameListOpen(false)
                  }}
                  type="button"
                  variant="outline"
                >
                  {!createListOpen && <Plus aria-hidden="true" />}
                  {createListOpen ? "Cancel" : "New list"}
                </Button>
                <Button
                  className="hidden h-10 rounded-full px-3 text-xs sm:inline-flex sm:px-4"
                  onClick={() => openNewGift()}
                  type="button"
                >
                  <Plus aria-hidden="true" /> Add item
                </Button>
                <Button
                  aria-label="Import or export list"
                  className="size-10 rounded-full"
                  onClick={() => setActionsOpen(true)}
                  size="icon"
                  type="button"
                  variant="outline"
                >
                  <ArrowDownUp aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
          {ownerLists.length > 1 && (
            <div className="flex items-center gap-2">
              <div
                aria-label="Wish lists"
                className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto"
                role="group"
              >
                {ownerLists.map((list) => (
                  <button
                    aria-pressed={selectedList.id === list.id}
                    className={`shrink-0 rounded-full px-4 py-2.5 text-xs font-semibold transition-colors ${selectedList.id === list.id ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground"}`}
                    key={list.id}
                    onClick={() => {
                      setListId(list.id)
                      setProductCategoryFilter("all")
                      setRenameListOpen(false)
                      setCreateListOpen(false)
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
              {own && (
                <Button
                  aria-expanded={createListOpen}
                  aria-label="Create another list"
                  className="size-10 rounded-full sm:hidden"
                  onClick={() => {
                    setCreateListOpen((open) => !open)
                    setRenameListOpen(false)
                  }}
                  size="icon"
                  type="button"
                  variant="outline"
                >
                  <Plus aria-hidden="true" />
                </Button>
              )}
            </div>
          )}
          {ownerLists.length === 1 && own && (
            <button
              className="w-fit text-xs font-semibold text-primary underline-offset-4 hover:underline sm:hidden"
              onClick={() => {
                setCreateListOpen((open) => !open)
                setRenameListOpen(false)
              }}
              type="button"
            >
              {createListOpen ? "Cancel new list" : "+ Create another list"}
            </button>
          )}
          {renameListOpen && own && (
            <form
              className="flex flex-col gap-2 rounded-2xl border border-border bg-white p-3 sm:flex-row"
              onSubmit={(event) => void renameSelectedList(event)}
            >
              <Input
                aria-label="Wish list name"
                autoFocus
                className="h-11 rounded-xl bg-white px-3"
                maxLength={100}
                onChange={(event) => setRenameListName(event.target.value)}
                value={renameListName}
              />
              <Button className="h-11 rounded-xl" disabled={busy} type="submit">
                Save name
              </Button>
              <Button
                className="h-11 rounded-xl"
                onClick={() => setRenameListOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
            </form>
          )}
          {createListOpen && own && (
            <form
              className="flex flex-col gap-2 rounded-2xl border border-border bg-white p-3 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault()
                void createList(listName)
              }}
            >
              <Input
                aria-label="New list name"
                autoFocus
                className="h-11 rounded-xl bg-white px-3"
                maxLength={100}
                onChange={(event) => setListName(event.target.value)}
                placeholder="Name your list, e.g. Books"
                value={listName}
              />
              <Button className="h-11 rounded-xl" disabled={busy} type="submit">
                Create list
              </Button>
            </form>
          )}
          <div className="flex items-center gap-2">
            <label className="relative block min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search items"
                className="h-9 rounded-full border-border bg-white pr-3 pl-9 text-[11px]"
                placeholder="Search items..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <Button
              aria-label={
                activeFilterCount > 0
                  ? `Open filters, ${activeFilterCount} active`
                  : "Open filters"
              }
              className="h-9 shrink-0 rounded-full px-2.5 text-[10px] md:hidden"
              onClick={() => setFiltersOpen(true)}
              type="button"
              variant="outline"
            >
              <SlidersHorizontal aria-hidden="true" className="size-3.5" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="grid size-5 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                  {activeFilterCount}
                </span>
              )}
            </Button>
            <div className="hidden items-center gap-2 md:flex">
              <label className="relative">
                <select
                  aria-label="Filter by gift type"
                  className="h-9 appearance-none rounded-full border border-border bg-white py-1.5 pr-8 pl-3 text-[10px] font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  onChange={(event) => setCategoryFilter(event.target.value)}
                  value={categoryFilter}
                >
                  <option value="all">Gift type: All</option>
                  {categories.map((category) => (
                    <option key={category.value} value={category.value}>
                      Gift type: {category.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
              </label>
              <label className="relative">
                <select
                  aria-label="Filter by price"
                  className="h-9 appearance-none rounded-full border border-border bg-white py-1.5 pr-8 pl-3 text-[10px] font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  onChange={(event) => setPriceFilter(event.target.value)}
                  value={priceFilter}
                >
                  {priceFilters.map((filter) => (
                    <option key={filter.value} value={filter.value}>
                      Price: {filter.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
              </label>
              <label className="relative">
                <select
                  aria-label="Sort items"
                  className="h-9 appearance-none rounded-full border border-border bg-white py-1.5 pr-8 pl-3 text-[10px] font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  onChange={(event) =>
                    setSortOrder(event.target.value as typeof sortOrder)
                  }
                  value={sortOrder}
                >
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
              </label>
              <div
                aria-label="Wishlist layout"
                className="flex rounded-full bg-muted p-1"
                role="group"
              >
                <button
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  className={`grid size-7 place-items-center rounded-full ${viewMode === "grid" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}
                  onClick={() => setViewMode("grid")}
                  type="button"
                >
                  <LayoutGrid aria-hidden="true" className="size-3.5" />
                </button>
                <button
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  className={`grid size-7 place-items-center rounded-full ${viewMode === "list" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}
                  onClick={() => setViewMode("list")}
                  type="button"
                >
                  <ListIcon aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 border-b border-border">
            <div
              aria-label="Product category tabs"
              className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto"
              role="group"
            >
              <button
                aria-pressed={productCategoryFilter === "all"}
                className={`flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-[11px] font-semibold transition-colors ${productCategoryFilter === "all" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                onClick={() => setProductCategoryFilter("all")}
                type="button"
              >
                <span>All products</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${productCategoryFilter === "all" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
                >
                  {listGiftCount}
                </span>
              </button>
              {availableProductCategories.map((category) => (
                <button
                  aria-pressed={productCategoryFilter === category.value}
                  className={`flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-[11px] font-semibold transition-colors ${productCategoryFilter === category.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                  key={category.value}
                  onClick={() => setProductCategoryFilter(category.value)}
                  type="button"
                >
                  <span>{category.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${productCategoryFilter === category.value ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
                  >
                    {productCategoryCounts.get(category.value) ?? 0}
                  </span>
                </button>
              ))}
            </div>
            {own && (
              <Button
                className="h-9 shrink-0 rounded-full px-2 text-[11px]"
                onClick={() => setCategoryManagerOpen(true)}
                type="button"
                variant="ghost"
              >
                <span className="sm:hidden">Manage</span>
                <span className="hidden sm:inline">Manage categories</span>
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {filtered.length} {filtered.length === 1 ? "item" : "items"}
              {productCategoryFilter !== "all" &&
                ` in ${productCategoryLabel(productCategoryFilter, customCategories)}`}
            </span>
            <div className="flex max-w-full items-center gap-2">
              <div
                aria-label="Wishlist layout"
                className="flex rounded-full bg-muted p-1 md:hidden"
                role="group"
              >
                <button
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  className={`grid size-7 place-items-center rounded-full ${viewMode === "grid" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}
                  onClick={() => setViewMode("grid")}
                  type="button"
                >
                  <LayoutGrid aria-hidden="true" className="size-3.5" />
                </button>
                <button
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  className={`grid size-7 place-items-center rounded-full ${viewMode === "list" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}
                  onClick={() => setViewMode("list")}
                  type="button"
                >
                  <ListIcon aria-hidden="true" className="size-3.5" />
                </button>
              </div>
              {own && (
                <Button
                  className="h-8 rounded-full px-2.5 text-[11px]"
                  onClick={() => {
                    const nextSelectionMode = !selectionMode
                    setSelectionMode(nextSelectionMode)
                    if (!nextSelectionMode) setSelected([])
                  }}
                  type="button"
                  variant={selectionMode ? "default" : "outline"}
                >
                  <Check aria-hidden="true" className="size-3.5" />
                  {selectionMode ? "Done" : "Select"}
                </Button>
              )}
            </div>
            {own && selectionMode && (
              <div className="flex w-full flex-wrap items-center gap-2 rounded-2xl border border-border bg-white p-3">
                <label className="flex min-h-10 items-center gap-2 rounded-lg bg-muted px-3 text-xs">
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
                  Select all visible
                </label>
                <span className="text-xs text-muted-foreground">
                  {selectedItems.length} selected
                </span>
                <Button
                  className="ml-auto rounded-full"
                  disabled={busy || selectedItems.length === 0}
                  onClick={() => void deleteSelected()}
                  type="button"
                  variant="destructive"
                >
                  <Trash2 aria-hidden="true" /> Delete selected
                </Button>
              </div>
            )}
          </div>
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent
              className="mx-auto max-h-[90dvh] w-full max-w-lg overflow-hidden rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl"
              side="bottom"
            >
              <SheetHeader className="border-b border-border px-5 pt-5 pb-4">
                <div className="flex items-center justify-between gap-3 pr-9">
                  <SheetTitle className="text-lg font-bold tracking-tight">
                    Filters
                  </SheetTitle>
                  <Button
                    className="h-8 rounded-full px-3 text-xs"
                    onClick={resetFilters}
                    type="button"
                    variant="ghost"
                  >
                    Reset
                  </Button>
                </div>
                <SheetDescription className="text-xs">
                  Narrow down the gifts in this list.
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
                <section aria-labelledby="gift-type-filter-title">
                  <h3
                    className="mb-2.5 text-xs font-bold text-foreground"
                    id="gift-type-filter-title"
                  >
                    Gift type
                  </h3>
                  <div
                    aria-label="Filter by gift type"
                    className="flex flex-wrap gap-1.5"
                    role="group"
                  >
                    {[
                      { value: "all", label: "All types" },
                      ...categories,
                    ].map((category) => (
                      <button
                        aria-pressed={categoryFilter === category.value}
                        className={`min-h-10 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                          categoryFilter === category.value
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-white text-foreground hover:bg-muted"
                        }`}
                        key={category.value}
                        onClick={() => setCategoryFilter(category.value)}
                        type="button"
                      >
                        {category.label}
                      </button>
                    ))}
                  </div>
                </section>
                <section aria-labelledby="price-filter-title">
                  <h3
                    className="mb-2.5 text-xs font-bold text-foreground"
                    id="price-filter-title"
                  >
                    Price
                  </h3>
                  <div
                    aria-label="Filter by price"
                    className="flex flex-wrap gap-1.5"
                    role="group"
                  >
                    {priceFilters.map((filter) => (
                      <button
                        aria-pressed={priceFilter === filter.value}
                        className={`min-h-10 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                          priceFilter === filter.value
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-white text-foreground hover:bg-muted"
                        }`}
                        key={filter.value}
                        onClick={() => setPriceFilter(filter.value)}
                        type="button"
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </section>
                <section aria-labelledby="sort-filter-title">
                  <h3
                    className="mb-2.5 text-xs font-bold text-foreground"
                    id="sort-filter-title"
                  >
                    Sort by
                  </h3>
                  <div
                    aria-label="Sort items"
                    className="flex flex-wrap gap-1.5"
                    role="group"
                  >
                    {sortOptions.map((option) => (
                      <button
                        aria-pressed={sortOrder === option.value}
                        className={`min-h-10 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                          sortOrder === option.value
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-white text-foreground hover:bg-muted"
                        }`}
                        key={option.value}
                        onClick={() => setSortOrder(option.value)}
                        type="button"
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
              <div className="border-t border-border bg-background px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <Button
                  className="h-12 w-full rounded-full"
                  onClick={() => setFiltersOpen(false)}
                  type="button"
                >
                  Show {filtered.length}{" "}
                  {filtered.length === 1 ? "item" : "items"}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
          {own && (
            <input
              ref={importInputRef}
              accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) {
                  setActionsOpen(false)
                  void importSpreadsheet(file)
                }
              }}
              type="file"
            />
          )}
          {own && (
            <input
              ref={pdfInputRef}
              accept=".pdf,application/pdf"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) {
                  setActionsOpen(false)
                  void importPdf(file)
                }
              }}
              type="file"
            />
          )}
          {own && (
            <Sheet open={actionsOpen} onOpenChange={setActionsOpen}>
              <SheetContent
                className="mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl sm:rounded-t-[2rem]"
                side="bottom"
              >
                <div
                  aria-hidden="true"
                  className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-border"
                />
                <SheetHeader className="px-5 pt-4 pb-3 sm:px-7">
                  <SheetTitle className="text-2xl font-bold tracking-tight">
                    Import &amp; export
                  </SheetTitle>
                  <SheetDescription>
                    Move gift ideas in or out of {selectedList.name}.
                  </SheetDescription>
                </SheetHeader>
                <div className="grid gap-3 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7">
                  <Button
                    className="h-12 justify-start rounded-xl"
                    disabled={busy}
                    onClick={() => pdfInputRef.current?.click()}
                    type="button"
                    variant="outline"
                  >
                    <Upload aria-hidden="true" /> Import CSV or Excel
                  </Button>
                  <Button
                    className="h-12 justify-start rounded-xl"
                    disabled={busy}
                    onClick={() => importInputRef.current?.click()}
                    type="button"
                    variant="outline"
                  >
                    <Upload aria-hidden="true" /> Import wishlist PDF
                  </Button>
                  <Button
                    className="h-12 justify-start rounded-xl"
                    onClick={exportListCsv}
                    type="button"
                    variant="outline"
                  >
                    <Download aria-hidden="true" /> Export current list as CSV
                  </Button>
                  {!childId && (
                    <Button
                      className="h-12 justify-start rounded-xl"
                      disabled={busy}
                      onClick={() => void importOriginalList()}
                      type="button"
                      variant="outline"
                    >
                      <Plus aria-hidden="true" /> Import original list
                    </Button>
                  )}
                  <p className="text-xs leading-5 text-muted-foreground">
                    Imports accept CSV, Excel, and Amazon-style printable
                    wishlist PDFs.
                    PDF items can be reviewed before they are added.
                  </p>
                </div>
              </SheetContent>
            </Sheet>
          )}
          {own && (
            <Sheet
              open={pdfReviewOpen}
              onOpenChange={(open) => {
                setPdfReviewOpen(open)
                if (!open) {
                  setPdfReviewItems([])
                  setPdfReviewStore("")
                }
              }}
            >
              <SheetContent
                className="mx-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl sm:rounded-t-[2rem]"
                side="bottom"
              >
                <div
                  aria-hidden="true"
                  className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-border"
                />
                <SheetHeader className="px-5 pt-4 pb-3 sm:px-7">
                  <SheetTitle className="text-2xl font-bold tracking-tight">
                    Review PDF items
                  </SheetTitle>
                  <SheetDescription>
                    Edit the extracted names and prices, then choose which
                    items to add to {selectedList.name}.
                  </SheetDescription>
                </SheetHeader>
                <div className="grid gap-3 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7">
                  <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                    Store{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                    <Input
                      aria-label="PDF import store"
                      className="h-11 rounded-xl bg-white px-3"
                      maxLength={100}
                      onChange={(event) =>
                        setPdfReviewStore(event.target.value)
                      }
                      placeholder="Amazon, Walmart, Target…"
                      value={pdfReviewStore}
                    />
                  </label>
                  <div className="max-h-[48dvh] space-y-3 overflow-y-auto">
                    {pdfReviewItems.map((item, index) => (
                      <article
                        className="grid grid-cols-[auto_1fr] gap-3 rounded-2xl border border-border bg-white p-3"
                        key={`${item.title}-${index}`}
                      >
                        <input
                          aria-label={`Import ${item.title}`}
                          checked={item.selected}
                          className="mt-3 size-5 accent-primary"
                          onChange={(event) =>
                            setPdfReviewItems((current) =>
                              current.map((entry, entryIndex) =>
                                entryIndex === index
                                  ? { ...entry, selected: event.target.checked }
                                  : entry
                              )
                            )
                          }
                          type="checkbox"
                        />
                        <div className="grid gap-2">
                          <Input
                            aria-label={`Item ${index + 1} name`}
                            className="min-h-11 rounded-xl bg-background px-3"
                            maxLength={120}
                            onChange={(event) =>
                              setPdfReviewItems((current) =>
                                current.map((entry, entryIndex) =>
                                  entryIndex === index
                                    ? { ...entry, title: event.target.value }
                                    : entry
                                )
                              )
                            }
                            value={item.title}
                          />
                          <Input
                            aria-label={`Item ${index + 1} price`}
                            className="h-11 rounded-xl bg-background px-3"
                            min="0"
                            placeholder="Price (optional)"
                            step="0.01"
                            type="number"
                            onChange={(event) =>
                              setPdfReviewItems((current) =>
                                current.map((entry, entryIndex) =>
                                  entryIndex === index
                                    ? { ...entry, price: event.target.value }
                                    : entry
                                )
                              )
                            }
                            value={item.price}
                          />
                        </div>
                      </article>
                    ))}
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Product links and photos aren’t extracted. You can add a
                    link later by editing an item.
                  </p>
                  <div className="sticky bottom-0 flex gap-2 border-t border-border bg-background/95 pt-3 pb-1 backdrop-blur">
                    <Button
                      className="h-12 flex-1 rounded-full"
                      disabled={
                        busy ||
                        pdfReviewItems.filter((item) => item.selected).length ===
                          0
                      }
                      onClick={() => void savePdfImport()}
                      type="button"
                    >
                      Add{" "}
                      {pdfReviewItems.filter((item) => item.selected).length}{" "}
                      selected
                    </Button>
                    <Button
                      className="h-12 rounded-full px-5"
                      disabled={busy}
                      onClick={() => setPdfReviewOpen(false)}
                      type="button"
                      variant="outline"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          )}
          {own && (
            <Sheet
              open={formOpen}
              onOpenChange={(open) => {
                setFormOpen(open)
              }}
            >
              <SheetContent
                className="mx-auto max-h-[92dvh] w-full max-w-xl overflow-hidden rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl sm:rounded-t-[2rem]"
                showCloseButton
                side="bottom"
              >
                <div
                  aria-hidden="true"
                  className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-border"
                />
                <SheetHeader className="px-5 pt-4 pb-3 sm:px-7">
                  <p className="text-xs font-bold tracking-[0.18em] text-muted-foreground uppercase">
                    {selectedList.name}
                  </p>
                  <SheetTitle className="text-2xl font-bold tracking-tight">
                    {editingId ? "Edit item" : "Add to your list"}
                  </SheetTitle>
                  <SheetDescription className="max-w-md text-sm">
                    {formStep === "link" && !editingId
                      ? "Paste a product link and we’ll look for its name, photo, and price."
                      : "Review the details. You can change anything before saving."}
                  </SheetDescription>
                </SheetHeader>
                <form
                  className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-7"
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
                        className="h-14 rounded-2xl bg-white px-4 text-base"
                        placeholder="Paste a link from any store"
                        type="url"
                        value={form.url}
                        onChange={(event) => {
                          setForm({
                            ...form,
                            url: event.target.value,
                            store: storeFromUrl(event.target.value),
                          })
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
                        {busy
                          ? "Looking for product details…"
                          : "Find product details"}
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
                      <p className="text-center text-xs leading-5 text-muted-foreground">
                        Some stores block automatic details. You can always
                        enter an item yourself.
                      </p>
                    </>
                  ) : (
                    <>
                      {editingId ? (
                        <div className="grid gap-2 rounded-2xl border border-border bg-white p-3">
                          <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                            Product link
                            <Input
                              aria-label="Product link"
                              className="h-12 rounded-xl bg-background px-3 text-base font-normal"
                              maxLength={2048}
                              onChange={(event) => {
                                const url = event.target.value
                                setForm((current) => ({
                                  ...current,
                                  url,
                                  store: storeFromUrl(url),
                                }))
                                setPreviewData(null)
                                setPreviewStatus("idle")
                              }}
                              placeholder="https://…"
                              type="url"
                              value={form.url}
                            />
                          </label>
                          <Button
                            className="h-11 w-full rounded-xl"
                            disabled={busy || !form.url.trim()}
                            onClick={() => void fetchProductDetails()}
                            type="button"
                            variant="outline"
                          >
                            <RefreshCw aria-hidden="true" className="size-4" />
                            {busy ? "Checking link…" : "Update details from link"}
                          </Button>
                          {previewStatus !== "idle" && (
                            <p className="text-xs text-muted-foreground">
                              {previewStatus === "found"
                                ? "Found updated product details. Review them below before saving."
                                : "No product details were available from this page. You can still update the fields manually."}
                            </p>
                          )}
                        </div>
                      ) : form.url ? (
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
                      ) : null}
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
                            className="h-12 rounded-xl bg-background px-3 text-base text-foreground"
                            maxLength={120}
                            placeholder="What are you wishing for?"
                            required={!form.url.trim()}
                            value={form.title}
                            onChange={(event) =>
                              setForm({ ...form, title: event.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                          Product category
                          <select
                            aria-label="Product category"
                            className="h-12 rounded-xl border border-input bg-white px-3 text-base font-normal text-foreground"
                            onChange={(event) =>
                              setForm({
                                ...form,
                                topicCategory: event.target.value,
                              })
                            }
                            value={form.topicCategory}
                          >
                            <option value="">
                              Automatic (
                              {productCategoryLabel(
                                suggestProductCategory(form.title, form.store),
                                customCategories
                              )}
                              )
                            </option>
                            {productCategories.map((category) => (
                              <option
                                key={category.value}
                                value={category.value}
                              >
                                {category.label}
                              </option>
                            ))}
                            {customCategories.map((category) => (
                              <option
                                key={category.id}
                                value={`custom:${category.id}`}
                              >
                                {category.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                          Price{" "}
                          <span className="font-normal text-muted-foreground">
                            (optional)
                          </span>
                          <Input
                            aria-label="Price in dollars"
                            className="h-12 rounded-xl bg-white px-3 text-base"
                            min="0"
                            placeholder="e.g. 24.99"
                            step="0.01"
                            type="number"
                            value={form.price}
                            onChange={(event) =>
                              setForm({ ...form, price: event.target.value })
                            }
                          />
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                          Gift type
                          <select
                            aria-label="Gift type"
                            className="h-12 rounded-xl border border-input bg-white px-3 text-base font-normal text-foreground"
                            onChange={(event) =>
                              setForm({
                                ...form,
                                category: event.target.value as GiftCategory,
                              })
                            }
                            value={form.category}
                          >
                            {categories.map((category) => (
                              <option
                                key={category.value}
                                value={category.value}
                              >
                                {category.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                        Store{" "}
                        <span className="font-normal text-muted-foreground">
                          (optional)
                        </span>
                        <Input
                          aria-label="Store"
                          className="h-12 rounded-xl bg-white px-3 text-base"
                          maxLength={100}
                          placeholder="Amazon, Walmart, Target…"
                          value={form.store}
                          onChange={(event) =>
                            setForm({ ...form, store: event.target.value })
                          }
                        />
                      </label>
                      <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                        Note{" "}
                        <span className="font-normal text-muted-foreground">
                          (optional)
                        </span>
                        <Input
                          aria-label="Description"
                          className="h-12 rounded-xl bg-white px-3 text-base"
                          placeholder="Size, color, or anything helpful"
                          value={form.notes}
                          onChange={(event) =>
                            setForm({ ...form, notes: event.target.value })
                          }
                        />
                      </label>
                      <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                        Image link{" "}
                        <span className="font-normal text-muted-foreground">
                          (optional)
                        </span>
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
                      <div className="sticky bottom-0 flex gap-2 border-t border-border bg-background/95 pt-3 pb-1 backdrop-blur">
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
          <div
            key={`${viewMode}-${sortOrder}`}
            className={
              viewMode === "grid"
                ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
                : "space-y-3"
            }
          >
            {sortedFiltered.map((gift, index) => {
              const claim = claims.find((item) => item.gift_id === gift.id)
              const teamUp = teamUps.find((item) => item.gift_id === gift.id)
              const categoryLabel = giftTypeLabel(gift.category)
              const retailer = storeDomain(gift.url ?? "") || gift.store
              return (
                <article
                  className={`wishlist-item-enter relative min-w-0 rounded-2xl border border-border bg-white shadow-sm transition-shadow hover:shadow-md ${viewMode === "grid" ? "flex flex-col p-2.5" : `flex items-center gap-3 p-3 sm:gap-4 sm:p-4 ${own && selectionMode ? "pr-14" : ""}`}`}
                  key={gift.id}
                  style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
                >
                  <button
                    className={
                      viewMode === "grid"
                        ? "flex min-w-0 flex-1 flex-col items-stretch text-left"
                        : "flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4"
                    }
                    onClick={() => setDetailId(gift.id)}
                    type="button"
                  >
                    {gift.image_url ? (
                      <img
                        alt=""
                        className={`shrink-0 rounded-xl bg-muted object-contain p-2 ${viewMode === "grid" ? "h-32 w-full" : "size-16 sm:size-20"}`}
                        loading="lazy"
                        src={gift.image_url}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`grid shrink-0 place-items-center rounded-xl text-white ${viewMode === "grid" ? `h-32 w-full ${index % 2 === 0 ? "bg-[#315db8]" : "bg-[#8da7ad]"}` : `size-16 sm:size-20 ${index % 2 === 0 ? "bg-[#315db8]" : "bg-[#8da7ad]"}`}`}
                      >
                        <GiftIcon className="size-7 sm:size-8" />
                      </span>
                    )}
                    <span
                      className={
                        viewMode === "grid"
                          ? "mt-2 w-full min-w-0"
                          : "min-w-0 flex-1"
                      }
                    >
                      <span className="line-clamp-2 block text-xs font-semibold text-foreground">
                        {gift.title}
                      </span>
                      {retailer && (
                        <span className="mt-1 block truncate text-[10px] text-muted-foreground">
                          {retailer}
                        </span>
                      )}
                      {!own && (
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {claim || teamUp ? "Taken care of" : "Available"}
                        </span>
                      )}
                    </span>
                  </button>
                  {own && selectionMode && (
                    <label className="absolute top-3 right-3 z-10 grid size-9 place-items-center rounded-full bg-white/95 shadow-sm">
                      <input
                        aria-label={`Select ${gift.title}`}
                        checked={selected.includes(gift.id)}
                        className="size-5 accent-primary"
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, gift.id]
                              : current.filter((id) => id !== gift.id)
                          )
                        }
                        type="checkbox"
                      />
                    </label>
                  )}
                  <div
                    className={
                      viewMode === "grid"
                        ? "mt-2 flex items-center justify-between gap-1"
                        : "flex shrink-0 flex-col items-end gap-2"
                    }
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="whitespace-nowrap text-[13px] font-bold text-foreground">
                        {gift.price === null
                          ? "No price"
                          : `$${Number(gift.price).toFixed(2)}`}
                      </span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {categoryLabel}
                      </span>
                    </span>
                    {own ? (
                      <Button
                        aria-label={`Edit ${gift.title}`}
                        className="size-8 shrink-0 rounded-full"
                        onClick={() => edit(gift)}
                        size="icon"
                        type="button"
                        variant="outline"
                      >
                        <Edit2 aria-hidden="true" className="size-4" />
                      </Button>
                    ) : claim || teamUp ? (
                      <span
                        aria-label="Taken care of"
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-primary"
                      >
                        <Check aria-hidden="true" className="size-4" />
                      </span>
                    ) : null}
                  </div>
                </article>
              )
            })}
            {own && productCategoryFilter !== "all" && viewMode === "grid" && (
              <button
                aria-label={`Add another ${productCategoryFilter === "books" ? "book" : "item"}`}
                className="wishlist-item-enter flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-sky-300 bg-transparent px-4 text-center text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50"
                onClick={() => openNewGift(productCategoryFilter)}
                type="button"
              >
                <Plus aria-hidden="true" className="size-6" />
                <span>
                  Add another{" "}
                  {productCategoryFilter === "books" ? "book" : "item"}
                </span>
              </button>
            )}
            {filtered.length === 0 && (
              <div
                className={`rounded-3xl border border-border bg-white px-5 py-8 text-center shadow-sm ${viewMode === "grid" ? "col-span-full" : ""}`}
              >
                <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-muted text-primary">
                  <GiftIcon aria-hidden="true" className="size-7" />
                </span>
                <h3 className="font-bold text-foreground">
                  {listGiftCount === 0
                    ? "Your list is ready"
                    : "No matching items"}
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-sm leading-5 text-muted-foreground">
                  {listGiftCount === 0
                    ? "Save a link or add a gift idea by hand. You can update it anytime."
                    : "Try another search or clear the filters to see your full list."}
                </p>
                {own &&
                  (listGiftCount === 0 ? (
                    <Button
                      className="mt-4 h-11 rounded-full px-5"
                      onClick={() => openNewGift()}
                      type="button"
                    >
                      <Plus aria-hidden="true" /> Add your first item
                    </Button>
                  ) : (
                    <Button
                      className="mt-4 rounded-full"
                      onClick={() => {
                        setSearch("")
                        setCategoryFilter("all")
                        setProductCategoryFilter("all")
                        setPriceFilter("all")
                      }}
                      type="button"
                      variant="outline"
                    >
                      Clear filters
                    </Button>
                  ))}
              </div>
            )}
          </div>
          {own && (
            <Button
              className="fixed right-20 bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-30 h-14 rounded-full text-base shadow-lg sm:hidden"
              onClick={() => openNewGift()}
              type="button"
            >
              <Plus aria-hidden="true" /> Add item
            </Button>
          )}
          {own && (
            <Sheet
              onOpenChange={setCategoryManagerOpen}
              open={categoryManagerOpen}
            >
              <SheetContent
                className="mx-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl sm:rounded-t-[2rem]"
                side="bottom"
              >
                <SheetHeader className="px-5 pt-6 sm:px-7">
                  <SheetTitle className="text-xl font-bold">
                    Product categories
                  </SheetTitle>
                  <SheetDescription>
                    Built-in categories are suggested from item details. Add
                    categories just for {selectedList.name}.
                  </SheetDescription>
                </SheetHeader>
                <div className="space-y-5 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7">
                  <div className="flex flex-wrap gap-2">
                    {productCategories.map((category) => (
                      <span
                        className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground"
                        key={category.value}
                      >
                        {category.label}
                      </span>
                    ))}
                  </div>
                  <form
                    className="grid gap-2 sm:grid-cols-[1fr_auto]"
                    onSubmit={(event) => void addCustomCategory(event)}
                  >
                    <Input
                      aria-label="New category name"
                      className="h-12 rounded-xl bg-white px-3 text-base"
                      maxLength={40}
                      onChange={(event) =>
                        setNewCategoryName(event.target.value)
                      }
                      placeholder="Add a category, e.g. Music"
                      value={newCategoryName}
                    />
                    <Button
                      className="h-12 rounded-xl"
                      disabled={busy || !selectedList}
                      type="submit"
                    >
                      <Plus aria-hidden="true" />
                      Add category
                    </Button>
                  </form>
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      This list
                    </h3>
                    {customCategories.length === 0 ? (
                      <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
                        No custom categories yet.
                      </p>
                    ) : (
                      customCategories.map((category) => (
                        <div
                          className="rounded-2xl border border-border bg-white p-3"
                          key={category.id}
                        >
                          {editingCategoryId === category.id ? (
                            <form
                              className="flex flex-wrap gap-2"
                              onSubmit={(event) => {
                                event.preventDefault()
                                void renameCustomCategory(category)
                              }}
                            >
                              <Input
                                aria-label={`Rename ${category.name}`}
                                autoFocus
                                className="h-11 min-w-0 flex-1 rounded-xl"
                                maxLength={40}
                                onChange={(event) =>
                                  setEditingCategoryName(event.target.value)
                                }
                                value={editingCategoryName}
                              />
                              <Button
                                className="h-11 rounded-xl"
                                disabled={busy}
                                type="submit"
                              >
                                Save
                              </Button>
                              <Button
                                className="h-11 rounded-xl"
                                onClick={() => {
                                  setEditingCategoryId(null)
                                  setEditingCategoryName("")
                                }}
                                type="button"
                                variant="outline"
                              >
                                Cancel
                              </Button>
                            </form>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                                {category.name}
                              </span>
                              <Button
                                aria-label={`Rename ${category.name}`}
                                className="size-10 shrink-0 rounded-full"
                                disabled={busy}
                                onClick={() => {
                                  setEditingCategoryId(category.id)
                                  setEditingCategoryName(category.name)
                                }}
                                size="icon"
                                type="button"
                                variant="outline"
                              >
                                <Edit2 aria-hidden="true" className="size-4" />
                              </Button>
                              <Button
                                aria-label={`Delete ${category.name}`}
                                className="size-10 shrink-0 rounded-full"
                                disabled={busy}
                                onClick={() =>
                                  void deleteCustomCategory(category)
                                }
                                size="icon"
                                type="button"
                                variant="destructive"
                              >
                                <Trash2
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </Button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          )}
          <Sheet
            open={detailGift !== undefined}
            onOpenChange={(open) => {
              if (!open) setDetailId(null)
            }}
          >
            <SheetContent
              className="mx-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl sm:rounded-t-[2rem]"
              side="bottom"
            >
              {detailGift && (
                <>
                  <SheetHeader className="px-5 pt-6 sm:px-7">
                    <SheetTitle className="pr-10 text-xl font-bold">
                      {detailGift.title}
                    </SheetTitle>
                    <SheetDescription>
                      {detailProductCategory}
                      {detailProductCategory?.toLowerCase() !==
                        detailGiftType?.toLowerCase() && ` · ${detailGiftType}`}
                      {detailGift.store ? ` · ${detailGift.store}` : ""}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="space-y-4 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm sm:px-7">
                    {detailGift.image_url ? (
                      <img
                        alt=""
                        className="max-h-64 w-full rounded-2xl bg-white object-contain p-3"
                        src={detailGift.image_url}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-40 w-full place-items-center rounded-2xl bg-muted text-primary"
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
                    <div className="flex flex-col gap-5 pt-2">
                      {detailGift.url && (
                        <a
                          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border px-4 font-semibold text-primary underline-offset-4 hover:underline"
                          href={detailGift.url}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <ExternalLink className="size-4" /> View item
                        </a>
                      )}
                      {own ? (
                        <>
                          <Button
                            className="h-12 w-full rounded-full"
                            onClick={() => {
                              setDetailId(null)
                              edit(detailGift)
                            }}
                            type="button"
                            variant="outline"
                          >
                            Edit item
                          </Button>
                          <Button
                            className="h-12 w-full rounded-full"
                            disabled={busy}
                            onClick={() => void deleteGift(detailGift)}
                            type="button"
                            variant="destructive"
                          >
                            <Trash2 aria-hidden="true" /> Delete item
                          </Button>
                        </>
                      ) : (
                        renderClaimActions(detailGift)
                      )}
                    </div>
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
