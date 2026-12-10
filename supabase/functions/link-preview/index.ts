import { isAmazonUrl } from "../../../src/lib/product-links.ts"

// Fetches a product page server-side and returns its title, image,
// description and price from Open Graph / Twitter / JSON-LD / meta tags.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
}

const empty = { title: null, image: null, description: null, price: null }
const MAX_BYTES = 1_500_000

function isPrivateHost(host: string) {
  const h = host.toLowerCase()
  return (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.includes(":") ||
    /^(127|10|0)\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  )
}

function decode(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .trim()
}

function metaContent(html: string, keys: string[]) {
  for (const tag of html.match(/<meta\s[^>]*>/gi) ?? []) {
    const key = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
    if (!key || !keys.includes(key.toLowerCase())) continue
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag)
    const value = content?.[1] ?? content?.[2]
    if (value?.trim()) return decode(value)
  }
  return null
}

// deno-lint-ignore no-explicit-any
function findProduct(node: any): any {
  if (!node || typeof node !== "object") return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProduct(item)
      if (found) return found
    }
    return null
  }
  const type = node["@type"]
  const types = Array.isArray(type) ? type : [type]
  if (
    types.some(
      (value) =>
        typeof value === "string" &&
        (value.toLowerCase() === "product" ||
          value.toLowerCase().endsWith("/product"))
    )
  ) {
    return node
  }
  for (const value of Object.values(node)) {
    const found = findProduct(value)
    if (found) return found
  }
  return null
}

function jsonLdProduct(html: string) {
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi
  let match
  while ((match = re.exec(html))) {
    try {
      const product = findProduct(JSON.parse(match[1]))
      if (product) return product
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return null
}

function firstString(value: unknown): string | null {
  if (typeof value === "string") return value
  if (Array.isArray(value)) return firstString(value[0])
  if (value && typeof value === "object") {
    return firstString((value as { url?: unknown }).url)
  }
  return null
}

function amazonImage(html: string) {
  const dynamic = /data-a-dynamic-image\s*=\s*["']({[^"']+})["']/i.exec(html)?.[1]
  if (dynamic) {
    try {
      const urls = Object.keys(JSON.parse(decode(dynamic)))
      if (urls[0]) return urls[0]
    } catch {
      // fall through
    }
  }
  return /id="landingImage"[^>]*src="([^"]+)"/i.exec(html)?.[1] ?? null
}

function absolute(value: string | null, base: string) {
  if (!value) return null
  try {
    const url = new URL(value, base)
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function parsePrice(value: unknown) {
  const number = Number(String(value ?? "").replace(/[^0-9.]/g, ""))
  return Number.isFinite(number) && number > 0 ? number : null
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  try {
    const { url } = await request.json()
    const target = new URL(String(url))
    if (
      !["http:", "https:"].includes(target.protocol) ||
      isPrivateHost(target.hostname)
    ) {
      return json(empty)
    }
    if (isAmazonUrl(target.toString())) return json(empty)
    const response = await fetch(target, {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    })
    if (!response.ok || isPrivateHost(new URL(response.url).hostname)) {
      return json(empty)
    }
    const html = (await response.text()).slice(0, MAX_BYTES)
    const base = response.url
    const product = jsonLdProduct(html)
    const offer = Array.isArray(product?.offers)
      ? product.offers[0]
      : product?.offers
    const priceSpecification = Array.isArray(offer?.priceSpecification)
      ? offer.priceSpecification[0]
      : offer?.priceSpecification

    const title =
      metaContent(html, ["og:title", "twitter:title", "title"]) ??
      firstString(product?.name) ??
      (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]
        ? decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)![1])
        : null)
    const image =
      absolute(
        metaContent(html, [
          "og:image",
          "og:image:secure_url",
          "twitter:image",
          "image",
        ]) ??
          firstString(product?.image) ??
          amazonImage(html),
        base
      )
    const description =
      metaContent(html, ["og:description", "twitter:description", "description"]) ??
      firstString(product?.description)
    const price = parsePrice(
      metaContent(html, [
        "product:price:amount",
        "og:price:amount",
        "price",
      ]) ??
        offer?.price ??
        offer?.lowPrice ??
        priceSpecification?.price
    )

    return json({
      title: title?.slice(0, 120) ?? null,
      image,
      description: description?.slice(0, 500) ?? null,
      price,
    })
  } catch {
    return json(empty)
  }
})
