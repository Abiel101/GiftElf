import { createClient } from "npm:@supabase/supabase-js@2"
import {
  extractAmazonAsin,
  isAmazonHost,
  isAmazonShortUrl,
  resolveAmazonShortUrl,
} from "../../../src/lib/product-links.ts"
import {
  isBlockedHostname,
  isBlockedIpAddress,
} from "../../../src/lib/image-validation.ts"

type AmazonProduct = {
  name: string | null
  price: number | null
  currency: string | null
  imageUrl: string | null
  images: string[]
  description: string | null
  asin: string | null
  method: "canopy" | "manual_needed"
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

function manualNeeded(asin: string | null = null): AmazonProduct {
  return {
    name: null,
    price: null,
    currency: null,
    imageUrl: null,
    images: [],
    description: null,
    asin,
    method: "manual_needed",
  }
}

function json(body: AmazonProduct, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

function isHttpsAmazonUrl(url: URL) {
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    isAmazonHost(url.hostname) &&
    !isBlockedHostname(url.hostname)
  )
}

async function publicAmazonHost(url: URL) {
  if (!isHttpsAmazonUrl(url)) return false

  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (host.includes(":") || /^\d+(?:\.|$)/.test(host)) {
    return !isBlockedIpAddress(host)
  }

  const results = await Promise.allSettled([
    Deno.resolveDns(host, "A"),
    Deno.resolveDns(host, "AAAA"),
  ])
  const addresses = results.flatMap((result) =>
    result.status === "fulfilled" ? result.value : []
  )
  return (
    addresses.length > 0 &&
    addresses.every((address) => !isBlockedIpAddress(address))
  )
}

async function resolveProductUrl(input: string) {
  let url = new URL(input)
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password ||
    url.port ||
    !isAmazonHost(url.hostname) ||
    isBlockedHostname(url.hostname)
  ) {
    throw new Error("Unsupported Amazon product URL.")
  }

  if (isAmazonShortUrl(url.toString())) {
    const signal = AbortSignal.timeout(8000)
    const resolved = await resolveAmazonShortUrl(
      url.toString(),
      async (currentUrl) => {
        const current = new URL(currentUrl)
        if (!(await publicAmazonHost(current))) {
          throw new Error("The Amazon link resolved to an unsafe host.")
        }
        const response = await fetch(current, {
          method: "GET",
          redirect: "manual",
          signal,
        })
        if (![301, 302, 303, 307, 308].includes(response.status)) {
          await response.body?.cancel()
          return null
        }
        const location = response.headers.get("location")
        await response.body?.cancel()
        return location
      }
    )
    url = new URL(resolved)
  }

  if (!(await publicAmazonHost(url))) {
    throw new Error("The Amazon link resolved to an unsafe host.")
  }
  return url.toString()
}

function httpsImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value)
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      isBlockedHostname(url.hostname)
    ) {
      return null
    }
    return url.toString()
  } catch {
    return null
  }
}

function mapCanopyProduct(value: unknown, asin: string): AmazonProduct {
  if (!value || typeof value !== "object") {
    throw new Error("Canopy returned no product.")
  }
  const data = value as {
    data?: { amazonProduct?: Record<string, unknown> | null }
  }
  const product = data.data?.amazonProduct
  if (!product) throw new Error("Canopy returned no product.")

  const priceValue =
    product.price && typeof product.price === "object"
      ? (product.price as { value?: unknown }).value
      : null
  const currencyValue =
    product.price && typeof product.price === "object"
      ? (product.price as { currency?: unknown }).currency
      : null
  const price =
    typeof priceValue === "number" &&
    Number.isFinite(priceValue) &&
    priceValue >= 0
      ? priceValue
      : null
  const currency =
    typeof currencyValue === "string" && /^[A-Z]{3}$/.test(currencyValue)
      ? currencyValue
      : null
  const suppliedImages = Array.isArray(product.imageUrls)
    ? product.imageUrls
        .map(httpsImageUrl)
        .filter((image): image is string => image !== null)
    : []
  const mainImage = httpsImageUrl(product.mainImageUrl)
  const images = [
    ...new Set(
      [mainImage, ...suppliedImages].filter(
        (image): image is string => image !== null
      )
    ),
  ]
  const bullets = Array.isArray(product.featureBullets)
    ? product.featureBullets.filter(
        (bullet): bullet is string =>
          typeof bullet === "string" && Boolean(bullet.trim())
      )
    : []
  const itemHighlights =
    typeof product.itemHighlights === "string" && product.itemHighlights.trim()
      ? product.itemHighlights.trim()
      : null
  const subtitle =
    typeof product.subtitle === "string" && product.subtitle.trim()
      ? product.subtitle.trim()
      : null

  return {
    name:
      typeof product.title === "string" && product.title.trim()
        ? product.title.trim().slice(0, 120)
        : null,
    price,
    currency,
    imageUrl: mainImage ?? images[0] ?? null,
    images,
    description:
      (bullets.length
        ? bullets.join("\n")
        : (itemHighlights ?? subtitle)
      )?.slice(0, 2000) ?? null,
    asin,
    method: "canopy",
  }
}

async function fetchFromProvider(asin: string): Promise<AmazonProduct> {
  const apiKey = Deno.env.get("AMAZON_API_KEY")
  if (!apiKey) throw new Error("AMAZON_API_KEY is not configured.")

  const url = new URL("https://rest.canopyapi.co/api/amazon/product")
  url.searchParams.set("asin", asin)
  url.searchParams.set("domain", "US")
  const response = await fetch(url, {
    headers: { "API-KEY": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`Canopy request failed with status ${response.status}.`)
  }
  return mapCanopyProduct(await response.json(), asin)
}

function cachedProduct(row: Record<string, unknown>, asin: string) {
  const updatedAt =
    typeof row.updated_at === "string" ? Date.parse(row.updated_at) : NaN
  const age = Date.now() - updatedAt
  if (!Number.isFinite(age) || age < 0 || age >= CACHE_MAX_AGE_MS) {
    return null
  }
  const images = Array.isArray(row.images)
    ? row.images.filter((image): image is string => typeof image === "string")
    : []
  return {
    name: typeof row.name === "string" ? row.name : null,
    price: typeof row.price === "number" ? row.price : null,
    currency: typeof row.currency === "string" ? row.currency : null,
    imageUrl: typeof row.image_url === "string" ? row.image_url : null,
    images,
    description: typeof row.description === "string" ? row.description : null,
    asin,
    method: "canopy" as const,
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (request.method !== "POST") return json(manualNeeded(), 405)

  const authorization = request.headers.get("authorization") ?? ""
  const token = authorization.replace(/^Bearer\s+/i, "")
  const supabaseUrl = Deno.env.get("SUPABASE_URL")
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!token || !supabaseUrl || !anonKey || !serviceKey) {
    return json(manualNeeded(), 401)
  }

  let asin: string | null = null
  try {
    const authClient = createClient(supabaseUrl, anonKey)
    const { data: authData, error: authError } =
      await authClient.auth.getUser(token)
    if (authError || !authData.user) return json(manualNeeded(), 401)

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: rateAllowed, error: rateError } = await admin.rpc(
      "consume_amazon_product_rate_limit",
      { p_user_id: authData.user.id }
    )
    if (rateError) {
      console.error("Amazon product rate-limit check failed:", rateError)
      return json(manualNeeded(), 503)
    }
    if (rateAllowed !== true) return json(manualNeeded(), 429)

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json(manualNeeded(), 400)
    }
    const input =
      body && typeof body === "object" && "url" in body
        ? (body as { url?: unknown }).url
        : null
    if (typeof input !== "string" || input.length > 4096) {
      return json(manualNeeded(), 400)
    }

    const productUrl = await resolveProductUrl(input)
    asin = extractAmazonAsin(productUrl)
    if (!asin) return json(manualNeeded())

    const { data: cachedRow, error: cacheReadError } = await admin
      .from("amazon_products")
      .select("*")
      .eq("asin", asin)
      .maybeSingle()
    if (cacheReadError) {
      console.error("Amazon product cache lookup failed:", cacheReadError)
    } else if (cachedRow) {
      const cached = cachedProduct(cachedRow, asin)
      if (cached) return json(cached)
    }

    const product = await fetchFromProvider(asin)
    const { error: cacheWriteError } = await admin
      .from("amazon_products")
      .upsert(
        {
          asin,
          name: product.name,
          price: product.price,
          currency: product.currency,
          image_url: product.imageUrl,
          images: product.images,
          description: product.description,
          method: product.method,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "asin" }
      )
    if (cacheWriteError) {
      console.error("Amazon product cache update failed:", cacheWriteError)
    }
    return json(product)
  } catch (error) {
    console.error("Amazon product lookup failed:", error)
    return json(manualNeeded(asin))
  }
})
