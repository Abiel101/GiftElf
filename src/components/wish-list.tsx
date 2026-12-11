import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  ArrowDownUp,
  BookOpen,
  Check,
  ChevronDown,
  Coffee,
  CreditCard,
  Download,
  Dumbbell,
  Edit2,
  ExternalLink,
  Gamepad2,
  SlidersHorizontal,
  Gift as GiftIcon,
  House,
  Laptop,
  LayoutGrid,
  List as ListIcon,
  Plus,
  RefreshCw,
  Search,
  Shirt,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Upload,
  type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { gifts as originalWishList } from "@/data/gifts"
import type { Database, GiftType, ProductCategory } from "@/lib/database.types"
import { storeGiftImage } from "@/lib/gift-image"
import {
  PENDING_GIFT_SHARE_KEY,
  isAmazonUrl,
  normalizeAmazonImageUrl,
  canonicalizeAmazonUrl,
  isAmazonShortUrl,
  parseShareTarget,
  parseSharedProductText,
} from "@/lib/product-links"
import type { ParsedProductText } from "@/lib/product-links"
import { isBlockedHostname, secureImageUrl } from "@/lib/image-validation"
import { fetchLinkPreview, resolveAmazonShortLink } from "@/lib/link-preview"
import type { LinkPreview } from "@/lib/link-preview"
import { notifyError, notifyInfo, notifySuccess } from "@/lib/notifications"
import type { GiftElfSupabaseClient } from "@/lib/supabase"

type Gift = Database["public"]["Tables"]["gifts"]["Row"]
type List = Database["public"]["Tables"]["wish_lists"]["Row"]
type CustomCategory =
  Database["public"]["Tables"]["wish_list_categories"]["Row"]
type Claim = Database["public"]["Tables"]["claims"]["Row"]
type TeamUp = Database["public"]["Tables"]["team_ups"]["Row"]
type TeamUpMember = Database["public"]["Tables"]["team_up_members"]["Row"]
type ClaimEvent = Database["public"]["Tables"]["claim_events"]["Row"]
type AboutYouProfile = Database["public"]["Tables"]["about_you_profiles"]["Row"]

export type WishListSidebarActions = {
  onNewList: () => void
  onStartNextYear: () => void
}

type Props = {
  client: GiftElfSupabaseClient
  familyId: string
  familyYear: number
  favoriteItems: string[]
  thingsTheyLike: string[]
  ownerName: string
  ownerId: string
  childId: string | null
  canManage?: boolean
  userId: string
  members: { id: string; display_name: string }[]
  lists: List[]
  gifts: Gift[]
  claims: Claim[]
  claimEvents: ClaimEvent[]
  teamUps: TeamUp[]
  teamUpMembers: TeamUpMember[]
  pendingId: string
  loading: boolean
  refresh: () => Promise<void>
  claimGift: (id: string) => Promise<void>
  confirmPurchase: (id: string, proofUrl: string) => Promise<void>
  releaseClaim: (id: string) => Promise<void>
  createTeamUp: (
    id: string,
    note: string,
    targetAmount: number | null
  ) => Promise<void>
  joinTeamUp: (id: string) => Promise<void>
  setGiftNotNeeded: (id: string, note: string) => Promise<void>
  setGiftAvailable: (id: string) => Promise<void>
  onSidebarActionsChange?: (actions: WishListSidebarActions | null) => void
}

type GiftForm = {
  title: string
  url: string
  store: string
  image: string
  price: string
  category: GiftType
  topicCategory: string
  notes: string
  priority: "top_pick" | "normal"
  tags: string
}

type PdfReviewItem = {
  title: string
  price: string
  selected: boolean
}

type YearImportReviewItem = {
  gift: Gift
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
  priority: "normal",
  tags: "",
}

const categories: { value: GiftType; label: string }[] = [
  { value: "want", label: "Wants" },
  { value: "need", label: "Needs" },
  { value: "gift_card", label: "Gift cards" },
  { value: "nice_to_have", label: "Nice-to-have" },
]

const listOccasionOptions = [
  { value: "wishlist", label: "Christmas wish list" },
  { value: "birthday", label: "Birthday wish list" },
]

const aboutYouQuestions = [
  "What are you excited about or enjoying lately?",
  "What do you like doing in your free time?",
  "What could you talk about for hours?",
  "What kinds of books, shows, games, or music do you enjoy?",
  "Are you learning something new or working toward a goal?",
  "What small things make you feel understood or appreciated?",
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

const productCategoryIcons: Record<ProductCategory, LucideIcon> = {
  technology: Laptop,
  books: BookOpen,
  toys_games: Gamepad2,
  clothing: Shirt,
  home: House,
  beauty: Sparkles,
  sports_outdoors: Dumbbell,
  food_drink: Coffee,
  experiences: Ticket,
  gift_cards: CreditCard,
  other: GiftIcon,
}

const screenshotImageTypes = [
  { mimeType: "image/png", extension: "png" },
  { mimeType: "image/jpeg", extension: "jpg" },
  { mimeType: "image/webp", extension: "webp" },
  { mimeType: "image/gif", extension: "gif" },
] as const
const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024

function ProductCategoryIcon({
  category,
  className,
}: {
  category: string
  className: string
}) {
  const iconCategory =
    productCategories.find((item) => item.value === category)?.value ?? "other"
  const Icon = productCategoryIcons[iconCategory]
  return <Icon aria-hidden="true" className={className} />
}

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
  ["food_drink", /\b(coffee|tea|chocolate|snacks?|food|drink|beverages?)\b/i],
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
    productCategoryPatterns.find(([, pattern]) =>
      pattern.test(searchText)
    )?.[0] ?? "other"
  )
}

function productCategoryFromImport(
  value: string,
  title: string,
  store: string | null
): ProductCategory {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, "")
  const match = productCategories.find(
    (category) =>
      category.value.replace(/[^a-z0-9]/g, "") === normalized ||
      category.label.toLowerCase().replace(/[^a-z0-9]/g, "") === normalized
  )
  return match?.value ?? suggestProductCategory(title, store)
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

function giftTypeLabel(category: GiftType) {
  return categories.find((item) => item.value === category)?.label ?? "Want"
}

function productCategoryValue(gift: Gift) {
  return gift.custom_category_id
    ? `custom:${gift.custom_category_id}`
    : gift.category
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

function readPendingGiftShare(): ParsedProductText | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.sessionStorage.getItem(PENDING_GIFT_SHARE_KEY)
    if (raw) {
      const share = JSON.parse(raw) as {
        title?: unknown
        url?: unknown
      }
      if (typeof share.url === "string") {
        const url = webUrl(share.url)
        if (url) {
          return {
            url,
            title:
              typeof share.title === "string" ? share.title.slice(0, 120) : "",
          }
        }
      }
    }
  } catch (error) {
    console.error("Could not read the pending shared gift link.", error)
  }

  const params = new URLSearchParams(window.location.search)
  if (params.get("share") !== "gift") return null
  return parseShareTarget({
    title: params.get("title") ?? "",
    text: params.get("text") ?? "",
    url: params.get("url") ?? "",
  })
}

function storeFromUrl(value: string) {
  const url = webUrl(value)
  if (!url) return ""
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  if (isAmazonUrl(url)) return "Amazon"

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

function categoryFromLegacy(category: string): GiftType {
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
  ownerName,
  ownerId,
  childId,
  canManage = false,
  userId,
  members,
  lists,
  gifts,
  claims,
  claimEvents,
  teamUps,
  teamUpMembers,
  pendingId,
  loading,
  refresh,
  claimGift,
  confirmPurchase,
  releaseClaim,
  createTeamUp,
  joinTeamUp,
  setGiftNotNeeded,
  setGiftAvailable,
  onSidebarActionsChange,
}: Props) {
  const own = ownerId === userId || canManage
  const ownerLists = lists.filter(
    (list) => list.owner_id === ownerId && list.child_id === childId
  )
  const availableNewListOccasions = listOccasionOptions.filter(
    (occasion) =>
      !ownerLists.some(
        (list) => list.year === familyYear && list.occasion === occasion.value
      )
  )
  const [listId, setListId] = useState("")
  const selectedList =
    ownerLists.find((list) => list.id === listId) ?? ownerLists[0]
  const isArchived =
    selectedList !== undefined && selectedList.year < new Date().getFullYear()
  const canEditList = own && !isArchived
  const currentListId = selectedList?.id
  const [listName, setListName] = useState("")
  const [newListOccasion, setNewListOccasion] = useState("birthday")
  const [renameListOpen, setRenameListOpen] = useState(false)
  const [renameListName, setRenameListName] = useState("")
  const [createListOpen, setCreateListOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState("")
  const [activeContentTab, setActiveContentTab] = useState<
    "wishlist" | "about-you"
  >("wishlist")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [productCategoryFilter, setProductCategoryFilter] = useState("all")
  const [priceFilter, setPriceFilter] = useState("all")
  const [availableOnly, setAvailableOnly] = useState(!own)
  const [topPicksOnly, setTopPicksOnly] = useState(false)
  const [claimedByMeOnly, setClaimedByMeOnly] = useState(false)
  const [incomingShare] = useState<ParsedProductText | null>(() =>
    canEditList ? readPendingGiftShare() : null
  )
  const [aboutYouProfileState, setAboutYouProfileState] =
    useState<AboutYouProfile | null>(null)
  const [aboutYouDraftState, setAboutYouDraftState] = useState<{
    listId: string
    content: string
  } | null>(null)
  const aboutYouDirtyRef = useRef(false)
  const aboutYouContent =
    aboutYouProfileState?.list_id === currentListId
      ? aboutYouProfileState.content
      : ""
  const aboutYouDraft =
    aboutYouDraftState?.listId === currentListId
      ? aboutYouDraftState.content
      : aboutYouContent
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
  const [form, setForm] = useState<GiftForm>(() =>
    incomingShare
      ? {
          ...blankGift,
          title: incomingShare.title,
          url: incomingShare.url,
          store: storeFromUrl(incomingShare.url),
        }
      : blankGift
  )
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(Boolean(incomingShare))
  const [formStep, setFormStep] = useState<"link" | "details">("link")
  const [previewData, setPreviewData] = useState<LinkPreview | null>(null)
  const [previewStatus, setPreviewStatus] = useState<
    "idle" | "found" | "unavailable"
  >("idle")
  const [failedImagePreview, setFailedImagePreview] = useState<string | null>(
    null
  )
  const [failedGiftImages, setFailedGiftImages] = useState<Set<string>>(
    () => new Set()
  )
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imageFilePreviewUrl, setImageFilePreviewUrl] = useState<string | null>(
    null
  )
  const imageFilePreviewUrlRef = useRef<string | null>(null)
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
  const [notNeededGiftId, setNotNeededGiftId] = useState<string | null>(null)
  const [notNeededNote, setNotNeededNote] = useState("")
  const [teamUpGiftId, setTeamUpGiftId] = useState<string | null>(null)
  const [teamUpNote, setTeamUpNote] = useState("")
  const [teamUpTargetAmount, setTeamUpTargetAmount] = useState("")
  const [yearImportOpen, setYearImportOpen] = useState(false)
  const [yearStartOpen, setYearStartOpen] = useState(false)
  const [yearImportItems, setYearImportItems] = useState<
    YearImportReviewItem[]
  >([])
  const [yearImportYear, setYearImportYear] = useState(familyYear + 1)
  const [yearImportOccasion, setYearImportOccasion] = useState("wishlist")
  const sidebarActionHandlersRef = useRef<WishListSidebarActions>({
    onNewList: () => {},
    onStartNextYear: () => {},
  })
  const sidebarActionsRef = useRef<WishListSidebarActions>({
    onNewList: () => sidebarActionHandlersRef.current.onNewList(),
    onStartNextYear: () => sidebarActionHandlersRef.current.onStartNextYear(),
  })

  useEffect(() => {
    return () => {
      if (imageFilePreviewUrlRef.current) {
        URL.revokeObjectURL(imageFilePreviewUrlRef.current)
        imageFilePreviewUrlRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!incomingShare) return
    try {
      window.sessionStorage.removeItem(PENDING_GIFT_SHARE_KEY)
    } catch (error) {
      console.error("Could not clear the pending shared gift link.", error)
    }

    const params = new URLSearchParams(window.location.search)
    if (params.get("share") === "gift") {
      for (const key of ["share", "title", "text", "url"]) {
        params.delete(key)
      }
      const query = params.toString()
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
      )
    }
  }, [incomingShare])

  useEffect(() => {
    let active = true
    if (!currentListId) return
    aboutYouDirtyRef.current = false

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

    function loadAboutYouProfile() {
      void client
        .from("about_you_profiles")
        .select("*")
        .eq("list_id", currentListId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!active) return
          if (error) {
            notifyError(error.message)
            return
          }
          setAboutYouProfileState(data)
          if (!aboutYouDirtyRef.current)
            setAboutYouDraftState({
              listId: currentListId,
              content: data?.content ?? "",
            })
        })
    }

    loadCategories()
    loadAboutYouProfile()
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
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "about_you_profiles",
          filter: `list_id=eq.${currentListId}`,
        },
        loadAboutYouProfile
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
  const giverClaims = own ? [] : claims
  const giverTeamUps = own ? [] : teamUps
  const claimByItemId = new Map(
    giverClaims.map((claim) => [claim.item_id, claim])
  )
  const teamUpByGiftId = new Map(
    giverTeamUps.map((teamUp) => [teamUp.gift_id, teamUp])
  )
  const teamUpMemberCounts = new Map<string, number>()
  const userTeamUpIds = new Set<string>()
  teamUpMembers.forEach((member) => {
    if (member.confirmed_at !== null) {
      teamUpMemberCounts.set(
        member.team_up_id,
        (teamUpMemberCounts.get(member.team_up_id) ?? 0) + 1
      )
    }
    if (member.user_id === userId) userTeamUpIds.add(member.team_up_id)
  })
  const memberById = new Map(members.map((member) => [member.id, member]))
  const isClaimedByMe = (giftId: string) => {
    const teamUp = teamUpByGiftId.get(giftId)
    return (
      claimByItemId.get(giftId)?.claimer_id === userId ||
      (teamUp !== undefined && userTeamUpIds.has(teamUp.id))
    )
  }
  const listGiftCount = listGifts.length
  const productCategoryCounts = new Map<string, number>()
  listGifts.forEach((gift) => {
    const value = productCategoryValue(gift)
    productCategoryCounts.set(
      value,
      (productCategoryCounts.get(value) ?? 0) + 1
    )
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
      (categoryFilter === "all" || gift.gift_type === categoryFilter) &&
      (productCategoryFilter === "all" ||
        productCategoryValue(gift) === productCategoryFilter) &&
      (!availableOnly ||
        (!claimByItemId.has(gift.id) && !teamUpByGiftId.has(gift.id))) &&
      (!topPicksOnly || gift.priority === "top_pick") &&
      (!claimedByMeOnly || isClaimedByMe(gift.id)) &&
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
        gift.gift_type,
        gift.category,
        gift.store,
        gift.tags.join(" "),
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
  const detailGiftType = detailGift ? giftTypeLabel(detailGift.gift_type) : null
  const detailClaimEvents = detailGift
    ? claimEvents.filter((event) => event.item_id === detailGift.id)
    : []
  const selectedVisible = filtered.filter((gift) => selected.includes(gift.id))
  const selectedItems = gifts.filter(
    (gift) => gift.list_id === currentListId && selected.includes(gift.id)
  )
  const activeFilterCount =
    Number(categoryFilter !== "all") +
    Number(priceFilter !== "all") +
    Number(sortOrder !== "newest") +
    Number(availableOnly) +
    Number(topPicksOnly) +
    Number(claimedByMeOnly)

  function resetFilters() {
    setCategoryFilter("all")
    setPriceFilter("all")
    setSortOrder("newest")
    setAvailableOnly(!own)
    setTopPicksOnly(false)
    setClaimedByMeOnly(false)
  }

  function report(error: unknown) {
    notifyError(
      error instanceof Error
        ? error.message
        : "Something went wrong. Try again."
    )
  }

  async function saveAboutYouProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedList) return
    const content = aboutYouDraft.trim()
    setBusy(true)
    try {
      const { data, error } = await client
        .from("about_you_profiles")
        .upsert(
          { list_id: selectedList.id, content },
          { onConflict: "list_id" }
        )
        .select("*")
        .single()
      if (error) throw new Error(error.message)
      aboutYouDirtyRef.current = false
      setAboutYouProfileState(data)
      setAboutYouDraftState({ listId: data.list_id, content: data.content })
      notifySuccess("About you profile saved.")
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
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
        categories: (current.listId === selectedList.id
          ? current.categories
          : []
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

  async function createList(
    name: string,
    openItems = false,
    year = familyYear,
    occasion = "wishlist"
  ) {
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
          year,
          occasion,
        })
        .select("*")
        .single()
      if (error) throw new Error(error.message)
      setListId(data.id)
      setActiveContentTab("wishlist")
      setProductCategoryFilter("all")
      setListName("")
      setNewListOccasion("birthday")
      setCreateListOpen(false)
      setRenameListOpen(false)
      setSelected([])
      await refresh()
      if (openItems) {
        setEditingId(null)
        setForm(blankGift)
        setScreenshotFile(null)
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

  const nextListYear =
    Math.max(familyYear, ...ownerLists.map((list) => list.year)) + 1
  const previousChristmasListIds = new Set(
    ownerLists
      .filter(
        (list) => list.year === nextListYear - 1 && list.occasion === "wishlist"
      )
      .map((list) => list.id)
  )
  const previousChristmasItems = gifts.filter((gift) =>
    previousChristmasListIds.has(gift.list_id)
  )

  function startNextYearList() {
    setActiveContentTab("wishlist")
    const occasion = "wishlist"
    const existing = ownerLists.find(
      (list) => list.year === nextListYear && list.occasion === occasion
    )
    if (existing) {
      setListId(existing.id)
      return
    }
    setYearStartOpen(true)
  }

  async function createNextYearList(importPreviousItems: boolean) {
    const occasion = "wishlist"
    setYearImportYear(nextListYear)
    setYearImportOccasion(occasion)

    if (importPreviousItems && previousChristmasItems.length > 0) {
      setYearImportItems(
        previousChristmasItems.map((gift) => ({ gift, selected: true }))
      )
      setYearStartOpen(false)
      setYearImportOpen(true)
      return
    }

    setYearStartOpen(false)
    await createList(
      `${ownerName} · ${nextListYear} Wish list`,
      true,
      nextListYear,
      occasion
    )
  }

  useEffect(() => {
    sidebarActionHandlersRef.current = {
      onNewList: () => {
        setActiveContentTab("wishlist")
        setNewListOccasion(availableNewListOccasions[0]?.value ?? "birthday")
        setCreateListOpen(true)
        setRenameListOpen(false)
      },
      onStartNextYear: () => void startNextYearList(),
    }
  })

  useEffect(() => {
    if (!onSidebarActionsChange) return
    onSidebarActionsChange(sidebarActionsRef.current)
    return () => onSidebarActionsChange(null)
  }, [onSidebarActionsChange])

  async function createNextYearListFromImport() {
    const selectedItems = yearImportItems
      .filter((item) => item.selected)
      .map((item) => item.gift)
    setBusy(true)
    try {
      const { data: list, error: listError } = await client
        .from("wish_lists")
        .insert({
          family_id: familyId,
          owner_id: ownerId,
          child_id: childId,
          name: `${ownerName} · ${yearImportYear} ${yearImportOccasion === "wishlist" ? "Wish list" : yearImportOccasion}`,
          year: yearImportYear,
          occasion: yearImportOccasion,
        })
        .select("*")
        .single()
      if (listError) throw new Error(listError.message)

      if (selectedItems.length > 0) {
        const sourceListIds = [
          ...new Set(selectedItems.map((item) => item.list_id)),
        ]
        const { data: sourceCategories, error: categoryError } = await client
          .from("wish_list_categories")
          .select("*")
          .in("list_id", sourceListIds)
        if (categoryError) throw new Error(categoryError.message)

        const categoryNames = [
          ...new Map(
            sourceCategories.map((category) => [
              category.name.toLocaleLowerCase(),
              category.name,
            ])
          ).values(),
        ]
        let newCategories: CustomCategory[] = []
        if (categoryNames.length > 0) {
          const { data, error } = await client
            .from("wish_list_categories")
            .insert(
              categoryNames.map((name) => ({
                list_id: list.id,
                family_id: familyId,
                owner_id: ownerId,
                name,
              }))
            )
            .select("*")
          if (error) throw new Error(error.message)
          newCategories = data
        }
        const categoryIdByName = new Map(
          newCategories.map((category) => [
            category.name.toLocaleLowerCase(),
            category.id,
          ])
        )
        const categoryNameById = new Map(
          sourceCategories.map((category) => [category.id, category.name])
        )
        const previews = await Promise.all(
          selectedItems.map((gift) =>
            gift.url ? fetchLinkPreview(client, gift.url) : null
          )
        )
        const additions = selectedItems.map((gift, index) => {
          const preview = previews[index]
          const sourceCategoryName = gift.custom_category_id
            ? categoryNameById.get(gift.custom_category_id)
            : undefined
          return {
            family_id: familyId,
            owner_id: ownerId,
            list_id: list.id,
            title: gift.title,
            url: gift.url,
            store: gift.store,
            image_url: preview?.image ?? gift.image_url,
            price: preview?.price ?? gift.price,
            category: gift.category,
            gift_type: gift.gift_type,
            custom_category_id: sourceCategoryName
              ? (categoryIdByName.get(sourceCategoryName.toLocaleLowerCase()) ??
                null)
              : null,
            notes: gift.notes,
            priority: gift.priority,
            tags: gift.tags,
            price_may_be_outdated: preview?.price === null || preview === null,
          }
        })
        const { error: giftError } = await client
          .from("gifts")
          .insert(additions)
        if (giftError) throw new Error(giftError.message)
      }

      setListId(list.id)
      setActiveContentTab("wishlist")
      setYearImportOpen(false)
      setYearImportItems([])
      setSelected([])
      await refresh()
      notifySuccess(
        `Created your ${yearImportYear} list${selectedItems.length ? ` with ${selectedItems.length} imported items` : ""}.`
      )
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
    setScreenshotFile(null)
    setFormStep("link")
    setPreviewData(null)
    setPreviewStatus("idle")
    setFailedImagePreview(null)
    setFormOpen(true)
  }

  function setScreenshotFile(file: File | null) {
    if (imageFilePreviewUrlRef.current) {
      URL.revokeObjectURL(imageFilePreviewUrlRef.current)
    }
    const previewUrl = file ? URL.createObjectURL(file) : null
    imageFilePreviewUrlRef.current = previewUrl
    setImageFile(file)
    setImageFilePreviewUrl(previewUrl)
  }

  async function fetchProductDetails() {
    const sharedText = parseSharedProductText(form.url)
    const productUrl = webUrl(sharedText?.url ?? form.url)
    if (!productUrl) {
      notifyError("Enter a product link that starts with http:// or https://.")
      return
    }
    const url: string = productUrl
    setBusy(true)
    try {
      if (isAmazonUrl(url)) {
        let product: {
          name: string | null
          price: number | null
          currency: string | null
          imageUrl: string | null
          images: string[]
          description: string | null
          asin: string | null
          method: string
        } | null = null
        let lookupFailed = false
        try {
          const { data, error } = await client.functions.invoke(
            "get-amazon-product",
            { body: { url } }
          )
          if (error) {
            lookupFailed = true
            console.error("Amazon product lookup failed:", error)
          } else if (data && typeof data === "object") {
            const result = data as Record<string, unknown>
            product = {
              name: typeof result.name === "string" ? result.name : null,
              price:
                typeof result.price === "number" &&
                Number.isFinite(result.price) &&
                result.price >= 0
                  ? result.price
                  : null,
              currency:
                typeof result.currency === "string" ? result.currency : null,
              imageUrl:
                typeof result.imageUrl === "string" ? result.imageUrl : null,
              images: Array.isArray(result.images)
                ? result.images.filter(
                    (image): image is string => typeof image === "string"
                  )
                : [],
              description:
                typeof result.description === "string"
                  ? result.description
                  : null,
              asin: typeof result.asin === "string" ? result.asin : null,
              method:
                typeof result.method === "string"
                  ? result.method
                  : "manual_needed",
            }
          }
        } catch (error) {
          lookupFailed = true
          console.error("Amazon product lookup failed:", error)
        }

        const image = product?.imageUrl
          ? secureImageUrl(product.imageUrl)
          : null
        const preview: LinkPreview = {
          title: product?.name ?? null,
          image,
          description: product?.description ?? null,
          price: product?.price ?? null,
        }
        const manualNeeded =
          lookupFailed || !product || product.method === "manual_needed"
        setForm((current) => ({
          ...current,
          url,
          title:
            current.title.trim() ||
            sharedText?.title ||
            (manualNeeded ? "" : product?.name) ||
            "",
          store: "Amazon",
          price:
            !manualNeeded &&
            product?.price !== null &&
            product?.price !== undefined
              ? product.price.toString()
              : current.price,
          image: image ?? current.image,
          notes: manualNeeded
            ? current.notes
            : (product?.description ?? current.notes),
        }))
        setPreviewData(manualNeeded ? null : preview)
        setPreviewStatus(
          !manualNeeded &&
            (preview.title ||
              preview.image ||
              preview.description ||
              preview.price !== null)
            ? "found"
            : "unavailable"
        )
        setFormStep("details")
        if (manualNeeded) {
          notifyInfo(
            "Amazon details aren’t available right now. Enter them manually and paste a copied image URL into the Image link field if you have one."
          )
        }
        return
      }

      const preview = await fetchLinkPreview(client, url)
      setPreviewData(preview)
      setForm((current) => ({
        ...current,
        url,
        title: current.title.trim() || sharedText?.title || preview.title || "",
        store: current.store || storeFromUrl(url),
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
    let url = webUrl(parseSharedProductText(form.url)?.url ?? form.url)
    const imageInput = form.image.trim()
    const localImage = /^\/img\/[A-Za-z0-9_.-]+$/.test(imageInput)
      ? imageInput
      : null
    const image = localImage ?? secureImageUrl(imageInput)
    const screenshotType = imageFile
      ? screenshotImageTypes.find((type) => type.mimeType === imageFile.type)
      : null
    if (
      imageFile &&
      (!screenshotType ||
        imageFile.size === 0 ||
        imageFile.size >= MAX_SCREENSHOT_BYTES)
    ) {
      notifyError("Choose a PNG, JPG, WEBP, or GIF screenshot under 10 MB.")
      return
    }
    if (
      (form.url.trim() && !url) ||
      (!imageFile && form.image.trim() && !image)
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
    const tags = [
      ...new Set(
        form.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      ),
    ]
    if (tags.length > 20 || tags.some((tag) => tag.length > 40)) {
      notifyError("Use up to 20 tags, with each tag 40 characters or fewer.")
      return
    }
    setBusy(true)
    try {
      if (url && isAmazonShortUrl(url)) {
        url = await resolveAmazonShortLink(client, url)
      }
      const amazonLink = url ? canonicalizeAmazonUrl(url) : null
      if (amazonLink?.canonicalUrl) url = amazonLink.canonicalUrl

      const preview = previewData
      const imageSource = imageFile
        ? null
        : (image ?? (preview?.image ? secureImageUrl(preview.image) : null))
      let savedImageUrl = localImage
      let originalImageUrl: string | null = null
      if (imageFile && screenshotType) {
        const path = `${userId}/${crypto.randomUUID()}.${screenshotType.extension}`
        const { error: uploadError } = await client.storage
          .from("gift-images")
          .upload(path, imageFile, {
            contentType: screenshotType.mimeType,
            upsert: false,
          })
        if (uploadError) throw new Error(uploadError.message)
        savedImageUrl = client.storage.from("gift-images").getPublicUrl(path)
          .data.publicUrl
      } else if (imageSource && !localImage) {
        const storedImage = await storeGiftImage(
          client,
          normalizeAmazonImageUrl(imageSource),
          imageSource
        )
        if (storedImage.error || !storedImage.imageUrl) {
          notifyError(storedImage.error ?? "The image could not be saved.")
          return
        }
        savedImageUrl = storedImage.imageUrl
        originalImageUrl = storedImage.originalImageUrl
        if (storedImage.warning) notifyInfo(storedImage.warning)
      }

      const title =
        form.title.trim() ||
        parseSharedProductText(form.url)?.title ||
        preview?.title ||
        (url && !amazonLink ? new URL(url).hostname : "")
      if (!title) throw new Error("Add an item name.")
      const store = form.store.trim() || (url ? storeFromUrl(url) : null)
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
        asin: amazonLink?.asin ?? null,
        image_url: savedImageUrl,
        original_image_url: originalImageUrl,
        store,
        price: price ?? preview?.price ?? null,
        gift_type: form.category,
        category:
          selectedProductCategory?.value ??
          suggestProductCategory(title, store),
        custom_category_id: selectedCustomCategory?.id ?? null,
        notes: form.notes.trim() || preview?.description || null,
        priority: form.priority,
        tags,
        price_may_be_outdated: false,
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
      setScreenshotFile(null)
      setEditingId(null)
      if (editingId) {
        setFailedGiftImages((current) => {
          const next = new Set(current)
          next.delete(editingId)
          return next
        })
      }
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
        [
          "Name",
          "URL",
          "Price",
          "Image URL",
          "Category",
          "Gift type",
          "Notes",
          "Store",
          "Priority",
          "Tags",
        ],
        ...listGifts.map((gift) => [
          gift.title,
          gift.url,
          gift.price?.toFixed(2) ?? null,
          gift.image_url,
          productCategoryLabel(productCategoryValue(gift), customCategories),
          giftTypeLabel(gift.gift_type),
          gift.notes,
          gift.store,
          gift.priority === "top_pick" ? "Top pick" : "Normal",
          gift.tags.join(", "),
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
          category: suggestProductCategory(gift.title, storeFromUrl(gift.link)),
          gift_type: categoryFromLegacy(gift.category),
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
        category: ["category", "productcategory", "topiccategory"],
        giftType: ["gift_type", "gifttype", "giftcategory", "type"],
        priority: ["priority", "topick", "featured"],
        tags: ["tags", "tag", "labels"],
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
        const giftType = valueFor("giftType") || category
        const rawPriority = valueFor("priority").toLowerCase()
        const priority: Gift["priority"] =
          rawPriority === "top_pick" ||
          rawPriority === "top pick" ||
          rawPriority === "yes" ||
          rawPriority === "true" ||
          rawPriority === "star"
            ? "top_pick"
            : "normal"
        const tags = [
          ...new Set(
            valueFor("tags")
              .split(/[,;|]/)
              .map((tag) => tag.trim().slice(0, 40))
              .filter(Boolean)
          ),
        ].slice(0, 20)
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
            category: productCategoryFromImport(
              category,
              title,
              valueFor("store") || storeFromUrl(rawUrl) || null
            ),
            gift_type: categoryFromLegacy(giftType),
            image_url:
              image ||
              (/^\/img\/[A-Za-z0-9_.-]+$/.test(rawImage) ? rawImage : null),
            notes: valueFor("notes").slice(0, 500) || null,
            priority,
            tags,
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
        if (!title || existing.has(normalized) || seen.has(normalized))
          return []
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
        category: suggestProductCategory(title, pdfReviewStore.trim() || null),
        gift_type: "want" as const,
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
    const claim = giverClaims.find((item) => item.item_id === gift.id)
    const teamUp = giverTeamUps.find((item) => item.gift_id === gift.id)
    const isClaimer = claim?.claimer_id === userId
    const isTeamUpMember = teamUpMembers.some(
      (member) =>
        member.team_up_id === teamUp?.id &&
        member.user_id === userId &&
        member.confirmed_at !== null
    )
    const claimerName =
      members.find((member) => member.id === claim?.claimer_id)?.display_name ??
      "A family member"
    const purchasedDate = claim?.purchased_at
      ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
          new Date(claim.purchased_at)
        )
      : null

    return (
      <div className="min-w-48 space-y-2">
        {claim?.state === "not_needed" ? (
          <>
            <span className="block text-sm font-semibold">Not needed</span>
            {claim.note && (
              <span className="block text-xs text-muted-foreground">
                {claim.note}
              </span>
            )}
            <Button
              disabled={pendingId === gift.id}
              onClick={() => void setGiftAvailable(gift.id)}
              size="sm"
              type="button"
              variant="outline"
            >
              Mark available
            </Button>
          </>
        ) : claim?.state === "purchased" ? (
          <>
            <span className="block text-sm font-semibold">
              Purchased by {claimerName}
              {purchasedDate ? ` · ${purchasedDate}` : ""}
            </span>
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
          </>
        ) : claim?.state === "team_up" ? (
          <>
            <span className="block text-sm font-semibold">
              Team-up (
              {
                teamUpMembers.filter(
                  (member) =>
                    member.team_up_id === teamUp?.id &&
                    member.confirmed_at !== null
                ).length
              }{" "}
              people)
            </span>
            {claim.team_up_note && (
              <span className="block text-xs text-muted-foreground">
                {claim.team_up_note}
              </span>
            )}
            {teamUp?.target_amount !== null &&
              teamUp?.target_amount !== undefined && (
                <span className="block text-xs text-muted-foreground">
                  Target ${Number(teamUp.target_amount).toFixed(2)}
                </span>
              )}
            {teamUp && !isTeamUpMember && (
              <Button
                disabled={pendingId === teamUp.id}
                onClick={() => void joinTeamUp(teamUp.id)}
                size="sm"
                type="button"
              >
                Join team-up
              </Button>
            )}
            {isClaimer && (
              <Button
                disabled={pendingId === gift.id}
                onClick={() => void releaseClaim(gift.id)}
                size="sm"
                type="button"
                variant="outline"
              >
                Release
              </Button>
            )}
          </>
        ) : claim ? (
          <>
            <span className="block text-sm font-semibold">
              {isClaimer ? "Claimed by you" : `Claimed by ${claimerName}`}
            </span>
            {isClaimer && purchaseGiftId === gift.id ? (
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
            ) : isClaimer ? (
              <div className="flex flex-wrap gap-1">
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
                <Button
                  disabled={pendingId === gift.id}
                  onClick={() => void releaseClaim(gift.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Release
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex flex-wrap gap-1">
            <Button
              disabled={pendingId === gift.id}
              onClick={() => void claimGift(gift.id)}
              size="sm"
            >
              Claim
            </Button>
            {gift.price !== null &&
              gift.price >= 60 &&
              (teamUpGiftId === gift.id ? (
                <form
                  className="w-full space-y-1.5"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const targetAmount = teamUpTargetAmount.trim()
                      ? Number(teamUpTargetAmount)
                      : null
                    if (
                      targetAmount !== null &&
                      (!Number.isFinite(targetAmount) || targetAmount < 0)
                    ) {
                      notifyError("Enter a valid team-up target amount.")
                      return
                    }
                    void createTeamUp(gift.id, teamUpNote, targetAmount)
                    setTeamUpGiftId(null)
                    setTeamUpNote("")
                    setTeamUpTargetAmount("")
                  }}
                >
                  <Input
                    aria-label="Team-up note"
                    maxLength={500}
                    onChange={(event) => setTeamUpNote(event.target.value)}
                    placeholder="Optional note"
                    value={teamUpNote}
                  />
                  <Input
                    aria-label="Team-up target amount"
                    min="0"
                    onChange={(event) =>
                      setTeamUpTargetAmount(event.target.value)
                    }
                    placeholder="Optional target amount"
                    step="0.01"
                    type="number"
                    value={teamUpTargetAmount}
                  />
                  <div className="flex gap-1">
                    <Button
                      disabled={pendingId === gift.id}
                      size="sm"
                      type="submit"
                    >
                      Open team-up
                    </Button>
                    <Button
                      onClick={() => setTeamUpGiftId(null)}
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
                  onClick={() => setTeamUpGiftId(gift.id)}
                  size="sm"
                  variant="outline"
                >
                  Team up
                </Button>
              ))}
          </div>
        )}
        {claim?.state !== "not_needed" &&
          (notNeededGiftId === gift.id ? (
            <form
              className="space-y-1.5"
              onSubmit={(event) => {
                event.preventDefault()
                void setGiftNotNeeded(gift.id, notNeededNote)
                setNotNeededGiftId(null)
                setNotNeededNote("")
              }}
            >
              <Input
                aria-label={`Reason ${gift.title} is not needed`}
                maxLength={500}
                onChange={(event) => setNotNeededNote(event.target.value)}
                placeholder="Reason (optional)"
                value={notNeededNote}
              />
              <div className="flex gap-1">
                <Button
                  disabled={pendingId === gift.id}
                  size="sm"
                  type="submit"
                >
                  Confirm
                </Button>
                <Button
                  onClick={() => {
                    setNotNeededGiftId(null)
                    setNotNeededNote("")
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
                setNotNeededGiftId(gift.id)
                setNotNeededNote("")
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              Mark not needed
            </Button>
          ))}
      </div>
    )
  }

  function edit(gift: Gift) {
    setEditingId(gift.id)
    setScreenshotFile(null)
    setFormStep("details")
    setPreviewData(null)
    setPreviewStatus("idle")
    setFailedImagePreview(null)
    setForm({
      title: gift.title,
      url: gift.url ?? "",
      store: gift.store ?? storeFromUrl(gift.url ?? ""),
      image: gift.original_image_url ?? gift.image_url ?? "",
      price: gift.price?.toString() ?? "",
      category: gift.gift_type,
      topicCategory: gift.custom_category_id
        ? `custom:${gift.custom_category_id}`
        : gift.category,
      notes: gift.notes ?? "",
      priority: gift.priority,
      tags: gift.tags.join(", "),
    })
    setFormOpen(true)
  }

  const imagePreviewCandidate =
    imageFilePreviewUrl ??
    secureImageUrl(form.image.trim()) ??
    (/^\/img\/[A-Za-z0-9_.-]+$/.test(form.image) ? form.image : null) ??
    (previewData?.image ? secureImageUrl(previewData.image) : null)
  const imagePreviewUrl =
    imagePreviewCandidate &&
    (imagePreviewCandidate.startsWith("/img/") ||
      imagePreviewCandidate.startsWith("blob:") ||
      !isBlockedHostname(new URL(imagePreviewCandidate).hostname))
      ? imagePreviewCandidate
      : null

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
              ? `Create a ${familyYear} list, then save gift items by link or add the details yourself.`
              : "No lists have been created yet."}
          </p>
          {canEditList && (
            <Button
              className="mt-5 h-12 w-full rounded-full sm:w-auto"
              disabled={busy}
              onClick={() =>
                void createList(
                  `${ownerName} · ${familyYear} Wish list`,
                  true,
                  familyYear
                )
              }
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
                {canEditList && (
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
                {canEditList && (
                  <Button
                    className="hidden h-10 rounded-full px-3 text-xs sm:inline-flex sm:px-4"
                    onClick={() => openNewGift()}
                    type="button"
                  >
                    <Plus aria-hidden="true" /> Add item
                  </Button>
                )}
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
                      setActiveContentTab("wishlist")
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
            </div>
          )}
          {renameListOpen && canEditList && (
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
          <Dialog
            onOpenChange={(open) => {
              setCreateListOpen(open)
              if (!open) setListName("")
            }}
            open={createListOpen && own}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold">
                  Create another list
                </DialogTitle>
                <DialogDescription>
                  Choose an occasion and name for this year&apos;s list.
                </DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void createList(listName, false, familyYear, newListOccasion)
                }}
              >
                <label className="grid gap-1.5 text-sm font-semibold">
                  List name
                  <Input
                    aria-label="New list name"
                    autoFocus
                    className="h-11 rounded-xl bg-white px-3"
                    maxLength={100}
                    onChange={(event) => setListName(event.target.value)}
                    placeholder="e.g. Birthday wish list"
                    required
                    value={listName}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  Occasion
                  <select
                    aria-label="List occasion"
                    className="h-11 rounded-xl border border-input bg-white px-3 text-sm font-normal"
                    onChange={(event) => setNewListOccasion(event.target.value)}
                    value={newListOccasion}
                  >
                    {availableNewListOccasions.map((occasion) => (
                      <option key={occasion.value} value={occasion.value}>
                        {occasion.label}
                      </option>
                    ))}
                  </select>
                </label>
                <DialogFooter>
                  <Button
                    onClick={() => {
                      setCreateListOpen(false)
                      setListName("")
                    }}
                    type="button"
                    variant="outline"
                  >
                    Cancel
                  </Button>
                  <Button
                    disabled={busy || availableNewListOccasions.length === 0}
                    type="submit"
                  >
                    Create list
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
          <Dialog open={yearStartOpen} onOpenChange={setYearStartOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold">
                  Start your {nextListYear} Christmas wish list?
                </DialogTitle>
                <DialogDescription>
                  {previousChristmasItems.length > 0
                    ? `You can review items from ${nextListYear - 1} and choose what you still want, or start with an empty list. Claims and purchase details are never copied.`
                    : `There are no items from ${nextListYear - 1} to import. Start with an empty list and add gifts when you’re ready.`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  onClick={() => setYearStartOpen(false)}
                  type="button"
                  variant="outline"
                >
                  Cancel
                </Button>
                {previousChristmasItems.length > 0 && (
                  <Button
                    disabled={busy}
                    onClick={() => void createNextYearList(false)}
                    type="button"
                    variant="outline"
                  >
                    Start fresh
                  </Button>
                )}
                <Button
                  disabled={busy}
                  onClick={() =>
                    void createNextYearList(previousChristmasItems.length > 0)
                  }
                  type="button"
                >
                  {previousChristmasItems.length > 0
                    ? "Review last year’s items"
                    : "Create list"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Sheet open={yearImportOpen} onOpenChange={setYearImportOpen}>
            <SheetContent
              className="mx-auto max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-[2rem] border-0 bg-background p-0 shadow-2xl"
              side="bottom"
            >
              <SheetHeader className="px-5 pt-6 sm:px-7">
                <SheetTitle className="text-xl">
                  Start your {yearImportYear} list
                </SheetTitle>
                <SheetDescription>
                  Still want these? Everything is selected to start. Uncheck
                  anything you no longer want.
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-3 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7">
                <div className="max-h-[48dvh] space-y-2 overflow-y-auto">
                  {yearImportItems.map(({ gift, selected }, index) => (
                    <label
                      className="flex items-center gap-3 rounded-xl border border-border bg-white p-3"
                      key={gift.id}
                    >
                      <input
                        checked={selected}
                        className="size-4 shrink-0 accent-primary"
                        onChange={(event) =>
                          setYearImportItems((items) =>
                            items.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, selected: event.target.checked }
                                : item
                            )
                          )
                        }
                        type="checkbox"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {gift.title}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {gift.price === null
                            ? "No price"
                            : `$${Number(gift.price).toFixed(2)}`}
                          {gift.tags.length > 0
                            ? ` · ${gift.tags.join(", ")}`
                            : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <Button
                  className="h-12 w-full rounded-full"
                  disabled={busy}
                  onClick={() => void createNextYearListFromImport()}
                  type="button"
                >
                  Create list with{" "}
                  {yearImportItems.filter((item) => item.selected).length}{" "}
                  selected
                </Button>
              </div>
            </SheetContent>
          </Sheet>
          {own && isArchived && (
            <p className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              This is a read-only archive from {selectedList.year}. You can
              still browse or export it.
            </p>
          )}
          <div
            aria-label="Wish list sections"
            className="flex items-center gap-1 border-b border-border"
            role="group"
          >
            <button
              aria-pressed={activeContentTab === "wishlist"}
              className={`flex min-h-10 items-center gap-2 border-b-2 px-3 text-xs font-semibold transition-colors ${activeContentTab === "wishlist" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              onClick={() => setActiveContentTab("wishlist")}
              type="button"
            >
              Wish list
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {listGiftCount}
              </span>
            </button>
            <button
              aria-pressed={activeContentTab === "about-you"}
              className={`flex min-h-10 items-center gap-2 border-b-2 px-3 text-xs font-semibold transition-colors ${activeContentTab === "about-you" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              onClick={() => {
                setDetailId(null)
                setActiveContentTab("about-you")
              }}
              type="button"
            >
              About you
            </button>
          </div>
          {activeContentTab === "about-you" && (
            <section className="rounded-2xl bg-white p-3.5 sm:p-4">
              {canEditList && (
                <form
                  className="grid gap-3"
                  onSubmit={(event) => void saveAboutYouProfile(event)}
                >
                  <label className="grid gap-1.5 text-sm font-semibold">
                    Share what you&apos;d like your family to know
                    <textarea
                      aria-label="About you profile"
                      className="min-h-48 resize-y rounded-xl border border-input bg-white px-3 py-3 text-sm leading-6 font-normal"
                      onChange={(event) => {
                        const content = event.target.value
                        setAboutYouDraftState({
                          listId: currentListId ?? "",
                          content,
                        })
                        aboutYouDirtyRef.current = content !== aboutYouContent
                      }}
                      placeholder="Tell your family what you enjoy, what you're curious about, or what you're spending time on lately. A few sentences or a simple list is perfect."
                      value={aboutYouDraft}
                    />
                    <span className="text-xs font-normal text-muted-foreground">
                      Plain text and line breaks are all you need.
                    </span>
                  </label>
                  <div className="rounded-xl border border-border bg-muted/30 px-3 py-2.5">
                    <h4 className="text-xs font-semibold text-foreground">
                      Questions to help you get started
                    </h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-5 text-muted-foreground">
                      {aboutYouQuestions.map((question) => (
                        <li key={question}>{question}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      className="h-10 shrink-0 rounded-xl"
                      disabled={busy || aboutYouDraft === aboutYouContent}
                      type="submit"
                    >
                      Save profile
                    </Button>
                    {aboutYouDraft !== aboutYouContent && (
                      <span className="text-xs text-muted-foreground">
                        Unsaved changes
                      </span>
                    )}
                  </div>
                </form>
              )}
              {aboutYouContent.trim() ? (
                <div
                  aria-label="Shared About you profile"
                  className={`rounded-xl bg-muted/50 px-3.5 py-3 text-sm leading-6 whitespace-pre-wrap text-foreground ${canEditList ? "mt-4" : ""}`}
                >
                  {aboutYouContent}
                </div>
              ) : (
                !canEditList && (
                  <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-sm text-muted-foreground">
                    {ownerName} hasn&apos;t shared anything here yet.
                  </p>
                )
              )}
            </section>
          )}
          {activeContentTab === "wishlist" && (
            <>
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
                      onChange={(event) =>
                        setCategoryFilter(event.target.value)
                      }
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
                  {!own && (
                    <div className="flex items-center gap-1">
                      <label className="flex items-center gap-1 rounded-full border border-border bg-white px-2 py-1.5 text-[10px] font-semibold">
                        <input
                          checked={availableOnly}
                          className="size-3 accent-primary"
                          onChange={(event) =>
                            setAvailableOnly(event.target.checked)
                          }
                          type="checkbox"
                        />
                        Available
                      </label>
                      <label className="flex items-center gap-1 rounded-full border border-border bg-white px-2 py-1.5 text-[10px] font-semibold">
                        <input
                          checked={topPicksOnly}
                          className="size-3 accent-primary"
                          onChange={(event) =>
                            setTopPicksOnly(event.target.checked)
                          }
                          type="checkbox"
                        />
                        Top picks
                      </label>
                      <label className="flex items-center gap-1 rounded-full border border-border bg-white px-2 py-1.5 text-[10px] font-semibold">
                        <input
                          checked={claimedByMeOnly}
                          className="size-3 accent-primary"
                          onChange={(event) =>
                            setClaimedByMeOnly(event.target.checked)
                          }
                          type="checkbox"
                        />
                        Mine
                      </label>
                    </div>
                  )}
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
                    className={`flex min-h-9 shrink-0 items-center gap-2 border-b-2 px-3 text-[11px] font-semibold whitespace-nowrap transition-colors ${productCategoryFilter === "all" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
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
                      className={`flex min-h-9 shrink-0 items-center gap-2 border-b-2 px-3 text-[11px] font-semibold whitespace-nowrap transition-colors ${productCategoryFilter === category.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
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
                {canEditList && (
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
                  {canEditList && (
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
                {canEditList && selectionMode && (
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
                                  (id) =>
                                    !filtered.some((gift) => gift.id === id)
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
                    {!own && (
                      <section aria-labelledby="giver-filter-title">
                        <h3
                          className="mb-2.5 text-xs font-bold text-foreground"
                          id="giver-filter-title"
                        >
                          Gift status
                        </h3>
                        <div className="grid gap-2">
                          {[
                            {
                              label: "Available only",
                              checked: availableOnly,
                              onChange: setAvailableOnly,
                            },
                            {
                              label: "Top picks",
                              checked: topPicksOnly,
                              onChange: setTopPicksOnly,
                            },
                            {
                              label: "Claimed by me",
                              checked: claimedByMeOnly,
                              onChange: setClaimedByMeOnly,
                            },
                          ].map((filter) => (
                            <label
                              className="flex min-h-10 items-center gap-2 rounded-xl border border-border bg-white px-3 text-xs font-semibold"
                              key={filter.label}
                            >
                              <input
                                checked={filter.checked}
                                className="size-4 accent-primary"
                                onChange={(event) =>
                                  filter.onChange(event.target.checked)
                                }
                                type="checkbox"
                              />
                              {filter.label}
                            </label>
                          ))}
                        </div>
                      </section>
                    )}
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
              {canEditList && (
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
              {canEditList && (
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
                        Move items in or out of {selectedList.name}.
                      </SheetDescription>
                    </SheetHeader>
                    <div className="grid gap-3 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7">
                      <Button
                        className="h-12 justify-start rounded-xl"
                        disabled={busy || isArchived}
                        onClick={() => importInputRef.current?.click()}
                        type="button"
                        variant="outline"
                      >
                        <Upload aria-hidden="true" /> Import CSV or Excel
                      </Button>
                      <Button
                        className="h-12 justify-start rounded-xl"
                        disabled={busy || isArchived}
                        onClick={() => pdfInputRef.current?.click()}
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
                        <Download aria-hidden="true" /> Export current list as
                        CSV
                      </Button>
                      {!childId && (
                        <Button
                          className="h-12 justify-start rounded-xl"
                          disabled={busy || isArchived}
                          onClick={() => void importOriginalList()}
                          type="button"
                          variant="outline"
                        >
                          <Plus aria-hidden="true" /> Import original list
                        </Button>
                      )}
                      <p className="text-xs leading-5 text-muted-foreground">
                        Imports accept CSV, Excel, and Amazon-style printable
                        wishlist PDFs. PDF items can be reviewed before they are
                        added.
                      </p>
                    </div>
                  </SheetContent>
                </Sheet>
              )}
              {canEditList && (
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
                                      ? {
                                          ...entry,
                                          selected: event.target.checked,
                                        }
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
                                        ? {
                                            ...entry,
                                            title: event.target.value,
                                          }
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
                                        ? {
                                            ...entry,
                                            price: event.target.value,
                                          }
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
                            pdfReviewItems.filter((item) => item.selected)
                              .length === 0
                          }
                          onClick={() => void savePdfImport()}
                          type="button"
                        >
                          Add{" "}
                          {
                            pdfReviewItems.filter((item) => item.selected)
                              .length
                          }{" "}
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
              {canEditList && (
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
                          ? "Paste a product link or shared text and we’ll look for its details."
                          : isAmazonUrl(form.url)
                            ? "Review the Amazon details. Add a copied image link or screenshot if you’d like."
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
                            maxLength={4096}
                            placeholder="Paste a link from any store"
                            inputMode="url"
                            type="text"
                            value={form.url}
                            onChange={(event) => {
                              const entered = event.target.value
                              const shared = parseSharedProductText(entered)
                              const url = shared?.url ?? entered
                              setForm((current) => ({
                                ...current,
                                url,
                                store: storeFromUrl(url),
                                ...(shared?.title
                                  ? { title: shared.title }
                                  : {}),
                              }))
                              setPreviewData(null)
                              setPreviewStatus("idle")
                              setFailedImagePreview(null)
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
                                <RefreshCw
                                  aria-hidden="true"
                                  className="size-4"
                                />
                                {busy
                                  ? "Checking link…"
                                  : "Update details from link"}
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
                            {imagePreviewUrl &&
                            failedImagePreview !== imagePreviewUrl ? (
                              <img
                                alt=""
                                className="size-24 rounded-xl bg-[#e9eef8] object-contain sm:size-28"
                                src={imagePreviewUrl}
                                onError={() =>
                                  setFailedImagePreview(imagePreviewUrl)
                                }
                              />
                            ) : (
                              <span className="grid size-24 place-items-center rounded-xl bg-muted text-primary sm:size-28">
                                <ProductCategoryIcon
                                  category={
                                    form.topicCategory.startsWith("custom:")
                                      ? "other"
                                      : form.topicCategory ||
                                        suggestProductCategory(
                                          form.title,
                                          form.store
                                        )
                                  }
                                  className="size-8"
                                />
                              </span>
                            )}
                            <label className="grid gap-1 text-sm font-semibold text-muted-foreground">
                              Name
                              <Input
                                aria-label="Item name"
                                className="h-12 rounded-xl bg-background px-3 text-base text-foreground"
                                maxLength={120}
                                placeholder="What are you wishing for?"
                                required={
                                  !form.url.trim() || isAmazonUrl(form.url)
                                }
                                value={form.title}
                                onChange={(event) =>
                                  setForm({
                                    ...form,
                                    title: event.target.value,
                                  })
                                }
                              />
                            </label>
                          </div>
                          <div className="grid gap-3 rounded-2xl border border-border bg-muted/35 p-3 sm:p-4">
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
                                    suggestProductCategory(
                                      form.title,
                                      form.store
                                    ),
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
                                  setForm({
                                    ...form,
                                    price: event.target.value,
                                  })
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
                                    category: event.target.value as GiftType,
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
                          <div className="grid gap-3 rounded-2xl border border-border bg-white/80 p-3 sm:p-4">
                            <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-sm font-semibold">
                              <input
                                checked={form.priority === "top_pick"}
                                className="size-4 accent-primary"
                                onChange={(event) =>
                                  setForm({
                                    ...form,
                                    priority: event.target.checked
                                      ? "top_pick"
                                      : "normal",
                                  })
                                }
                                type="checkbox"
                              />
                              <Star
                                aria-hidden="true"
                                className="size-4 text-amber-500"
                              />
                              Top pick
                            </label>
                            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                              Tags{" "}
                              <span className="font-normal text-muted-foreground">
                                (optional, comma-separated)
                              </span>
                              <Input
                                aria-label="Item tags"
                                className="h-12 rounded-xl bg-white px-3 text-base"
                                placeholder="desk, stocking stuffer"
                                value={form.tags}
                                onChange={(event) =>
                                  setForm({ ...form, tags: event.target.value })
                                }
                              />
                            </label>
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
                                  setForm({
                                    ...form,
                                    store: event.target.value,
                                  })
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
                                  setForm({
                                    ...form,
                                    notes: event.target.value,
                                  })
                                }
                              />
                            </label>
                          </div>
                          <div className="grid gap-3 rounded-2xl border border-border bg-muted/35 p-3 sm:p-4">
                            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                              Image link{" "}
                              <span className="font-normal text-muted-foreground">
                                (optional)
                              </span>
                              <Input
                                aria-label="Image link"
                                className="h-11 rounded-xl bg-white px-3"
                                maxLength={2048}
                                placeholder="Paste an image URL"
                                type="url"
                                value={form.image}
                                onChange={(event) => {
                                  setForm({
                                    ...form,
                                    image: event.target.value,
                                  })
                                  setFailedImagePreview(null)
                                }}
                              />
                              {imagePreviewUrl &&
                                failedImagePreview === imagePreviewUrl && (
                                  <span className="text-xs font-normal text-destructive">
                                    This image link could not be loaded. Check
                                    the URL and try another image.
                                  </span>
                                )}
                            </label>
                            <p className="text-xs leading-5 text-muted-foreground">
                              On the product page, right-click or long-press its
                              photo and choose “Copy Image Link,” then paste it
                              above. You can also upload a screenshot instead.
                            </p>
                            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
                              Upload a screenshot{" "}
                              <span className="font-normal text-muted-foreground">
                                (optional)
                              </span>
                              <input
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                aria-label="Upload a screenshot"
                                className="block w-full text-sm font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-2 file:font-semibold file:text-primary"
                                onChange={(event) => {
                                  const file =
                                    event.currentTarget.files?.[0] ?? null
                                  if (!file) {
                                    setScreenshotFile(null)
                                    return
                                  }
                                  if (
                                    !screenshotImageTypes.some(
                                      (type) => type.mimeType === file.type
                                    ) ||
                                    file.size === 0 ||
                                    file.size >= MAX_SCREENSHOT_BYTES
                                  ) {
                                    event.currentTarget.value = ""
                                    notifyError(
                                      "Choose a PNG, JPG, WEBP, or GIF screenshot under 10 MB."
                                    )
                                    return
                                  }
                                  setScreenshotFile(file)
                                  setFailedImagePreview(null)
                                }}
                                type="file"
                              />
                              <span className="text-xs leading-5 font-normal text-muted-foreground">
                                A screenshot stays with the wish-list item even
                                when you don’t have a product link.
                              </span>
                              {imageFile && (
                                <span className="truncate text-xs font-normal text-muted-foreground">
                                  {imageFile.name}
                                </span>
                              )}
                            </label>
                          </div>
                          <div className="sticky bottom-0 z-10 flex gap-2 border-t border-border bg-background pt-3 pb-1">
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
                  const claim = claimByItemId.get(gift.id)
                  const teamUp = teamUpByGiftId.get(gift.id)
                  const claimantName = claim
                    ? memberById.get(claim.claimer_id)?.display_name
                    : undefined
                  const teamUpCount = teamUp
                    ? (teamUpMemberCounts.get(teamUp.id) ?? 0)
                    : 0
                  const statusLabel = !claim
                    ? "Available"
                    : claim.state === "claimed"
                      ? `Claimed by ${claim.claimer_id === userId ? "you" : (claimantName ?? "a giver")}`
                      : claim.state === "purchased"
                        ? `Purchased by ${claim.claimer_id === userId ? "you" : (claimantName ?? "a giver")}${claim.purchased_at ? ` · ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(claim.purchased_at))}` : ""}`
                        : claim.state === "team_up"
                          ? `Team-up (${teamUpCount} ${teamUpCount === 1 ? "person" : "people"})`
                          : "Not needed"
                  const dimmed =
                    !own &&
                    (claim?.state === "purchased" ||
                      claim?.state === "not_needed")
                  const categoryLabel = giftTypeLabel(gift.gift_type)
                  const retailer = storeDomain(gift.url ?? "") || gift.store
                  return (
                    <article
                      className={`wishlist-item-enter relative min-w-0 rounded-2xl border border-border bg-white shadow-sm transition-shadow hover:shadow-md ${dimmed ? "opacity-60" : ""} ${viewMode === "grid" ? "flex flex-col p-2.5" : `flex items-center gap-3 p-3 sm:gap-4 sm:p-4 ${own && selectionMode ? "pr-14" : ""}`}`}
                      key={gift.id}
                      style={{ animationDelay: `${Math.min(index, 8) * 14}ms` }}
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
                        {gift.image_url && !failedGiftImages.has(gift.id) ? (
                          <img
                            alt=""
                            className={`shrink-0 rounded-xl bg-[#e9eef8] object-contain p-2 ${viewMode === "grid" ? "h-32 w-full" : "size-16 sm:size-20"}`}
                            loading="lazy"
                            src={gift.image_url}
                            onError={() =>
                              setFailedGiftImages((current) =>
                                new Set(current).add(gift.id)
                              )
                            }
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className={`grid shrink-0 place-items-center rounded-xl text-white ${viewMode === "grid" ? `h-32 w-full ${index % 2 === 0 ? "bg-[#315db8]" : "bg-[#8da7ad]"}` : `size-16 sm:size-20 ${index % 2 === 0 ? "bg-[#315db8]" : "bg-[#8da7ad]"}`}`}
                          >
                            <ProductCategoryIcon
                              category={productCategoryValue(gift)}
                              className="size-7 sm:size-8"
                            />
                          </span>
                        )}
                        <span
                          className={
                            viewMode === "grid"
                              ? "mt-2 w-full min-w-0"
                              : "min-w-0 flex-1"
                          }
                        >
                          <span className="flex items-start gap-1">
                            {gift.priority === "top_pick" && (
                              <Star
                                aria-label="Top pick"
                                className="mt-0.5 size-3.5 shrink-0 fill-amber-400 text-amber-500"
                              />
                            )}
                            <span className="line-clamp-2 block text-xs font-semibold text-foreground">
                              {gift.title}
                            </span>
                          </span>
                          {retailer && (
                            <span className="mt-1 block truncate text-[10px] text-muted-foreground">
                              {retailer}
                            </span>
                          )}
                          {!own && (
                            <span
                              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${claim?.state === "purchased" || claim?.state === "not_needed" ? "bg-muted text-muted-foreground" : "bg-emerald-50 text-emerald-800"}`}
                            >
                              {statusLabel}
                            </span>
                          )}
                          {gift.tags.length > 0 && (
                            <span className="mt-1 block truncate text-[10px] text-muted-foreground">
                              {gift.tags.map((tag) => `#${tag}`).join(" ")}
                            </span>
                          )}
                          {own && gift.price_may_be_outdated && (
                            <span className="mt-1 block text-[10px] font-medium text-amber-700">
                              Price may be outdated
                            </span>
                          )}
                        </span>
                      </button>
                      {canEditList && selectionMode && (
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
                          <span className="text-[13px] font-bold whitespace-nowrap text-foreground">
                            {gift.price === null
                              ? "No price"
                              : `$${Number(gift.price).toFixed(2)}`}
                          </span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            {categoryLabel}
                          </span>
                        </span>
                        {canEditList ? (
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
                        ) : null}
                      </div>
                      {!own && (
                        <div className="mt-2 w-full border-t border-border pt-2">
                          {renderClaimActions(gift)}
                        </div>
                      )}
                    </article>
                  )
                })}
                {canEditList &&
                  productCategoryFilter !== "all" &&
                  viewMode === "grid" && (
                    <button
                      aria-label={`Add another ${productCategoryFilter === "books" ? "book" : "item"}`}
                      className="wishlist-item-enter flex min-h-55 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-sky-300 bg-transparent px-4 text-center text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50"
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
                    {canEditList &&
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
            </>
          )}
          {activeContentTab === "wishlist" && canEditList && (
            <Button
              className="fixed right-20 bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-30 h-14 rounded-full text-base shadow-lg sm:hidden"
              onClick={() => openNewGift()}
              type="button"
            >
              <Plus aria-hidden="true" /> Add item
            </Button>
          )}
          {canEditList && (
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
                                <Trash2 aria-hidden="true" className="size-4" />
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
                    {detailGift.image_url &&
                    !failedGiftImages.has(detailGift.id) ? (
                      <img
                        alt=""
                        className="max-h-64 w-full rounded-2xl bg-[#e9eef8] object-contain p-3"
                        src={detailGift.image_url}
                        onError={() =>
                          setFailedGiftImages((current) =>
                            new Set(current).add(detailGift.id)
                          )
                        }
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-40 w-full place-items-center rounded-2xl bg-muted text-primary"
                      >
                        <ProductCategoryIcon
                          category={productCategoryValue(detailGift)}
                          className="size-12"
                        />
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
                    {detailGift.price_may_be_outdated && own && (
                      <p className="text-xs font-medium text-amber-700">
                        Price may be outdated. Check the retailer before
                        sharing.
                      </p>
                    )}
                    {!own && (
                      <div className="rounded-2xl border border-border bg-white p-3">
                        <h3 className="text-sm font-bold">Gift status</h3>
                        <div className="mt-2">
                          {renderClaimActions(detailGift)}
                        </div>
                        {detailClaimEvents.length > 0 && (
                          <div className="mt-4 border-t border-border pt-3">
                            <h4 className="text-xs font-bold">Activity</h4>
                            <ul className="mt-2 space-y-2">
                              {detailClaimEvents.map((event) => (
                                <li
                                  className="text-xs leading-5 text-muted-foreground"
                                  key={event.id}
                                >
                                  <span className="font-semibold text-foreground">
                                    {members.find(
                                      (member) => member.id === event.actor_id
                                    )?.display_name ?? "A giver"}
                                  </span>{" "}
                                  {event.event_type.replaceAll("_", " ")}
                                  {" · "}
                                  {new Intl.DateTimeFormat(undefined, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(event.created_at))}
                                  {event.note && ` · ${event.note}`}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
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
                      {canEditList ? (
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
                      ) : null}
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
