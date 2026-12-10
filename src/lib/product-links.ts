const amazonDomain = /(^|\.)amazon\.[a-z]{2,}(?:\.[a-z]{2,})?$/i
const amazonShortDomains = new Set(["a.co", "amzn.to", "amzn.eu"])

export type ParsedProductText = {
  url: string
  title: string
}

export const PENDING_GIFT_SHARE_KEY = "giftelf.pending-gift-share"

export type AmazonProductLink = {
  asin: string | null
  canonicalUrl: string | null
}

export function isAmazonHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/^www\./, "")
  return amazonDomain.test(host) || amazonShortDomains.has(host)
}

export function isAmazonUrl(value: string) {
  try {
    return isAmazonHost(new URL(value).hostname)
  } catch {
    return false
  }
}

export function isAmazonShortUrl(value: string) {
  try {
    return amazonShortDomains.has(new URL(value).hostname.toLowerCase())
  } catch {
    return false
  }
}

export async function resolveAmazonShortUrl(
  value: string,
  followRedirect: (url: string) => Promise<string | null>
) {
  let current = new URL(value)
  if (
    current.protocol !== "https:" ||
    current.username ||
    current.password ||
    !amazonShortDomains.has(current.hostname.toLowerCase())
  ) {
    throw new Error("Enter an Amazon short link.")
  }

  for (let redirects = 0; redirects < 5; redirects += 1) {
    const location = await followRedirect(current.toString())
    if (!location) {
      throw new Error("This short link did not resolve to a product.")
    }
    const destination = new URL(location, current)
    if (
      destination.protocol !== "https:" ||
      destination.username ||
      destination.password ||
      !isAmazonHost(destination.hostname)
    ) {
      throw new Error("This short link has an unsupported destination.")
    }
    if (!amazonShortDomains.has(destination.hostname.toLowerCase())) {
      return destination.toString()
    }
    current = destination
  }

  throw new Error("This short link redirected too many times.")
}

export function extractAmazonAsin(value: string) {
  try {
    const url = new URL(value)
    if (!isAmazonHost(url.hostname) || amazonShortDomains.has(url.hostname))
      return null
    const asin = /\/(?:dp|gp\/product)\/([a-z0-9]{10})(?:[/?]|$)/i.exec(
      url.pathname
    )?.[1]
    return asin?.toUpperCase() ?? null
  } catch {
    return null
  }
}

export function canonicalizeAmazonUrl(value: string): AmazonProductLink | null {
  try {
    const url = new URL(value)
    if (!isAmazonHost(url.hostname) || amazonShortDomains.has(url.hostname))
      return null
    const asin = extractAmazonAsin(value)
    if (!asin) return { asin: null, canonicalUrl: null }
    const host = url.hostname.toLowerCase().replace(/^www\./, "")
    return { asin, canonicalUrl: `https://${host}/dp/${asin}` }
  } catch {
    return null
  }
}

function cleanSharedTitle(value: string) {
  return value
    .replace(
      /^\s*check\s+out\s+this\s+(?:item|product)\s+on\s+amazon[:.!?\s-]*/i,
      ""
    )
    .replace(/^\s*(?:amazon\s+share|shared\s+from\s+amazon)[:\s-]*/i, "")
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim()
}

export function parseSharedProductText(
  value: string
): ParsedProductText | null {
  const match = /https?:\/\/[^\s<>"'()]+/i.exec(value)
  if (!match) return null
  const rawUrl = match[0].replace(/[.,!?;:]+$/, "")
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  const title = cleanSharedTitle(
    `${value.slice(0, match.index)} ${value.slice(match.index + match[0].length)}`
  )
    .replace(/\s+/g, " ")
    .slice(0, 120)
  return { url: url.toString(), title }
}

export function parseShareTarget({
  title,
  text,
  url,
}: {
  title: string
  text: string
  url: string
}): ParsedProductText | null {
  const parsedText = parseSharedProductText(text)
  const targetUrl = parsedText?.url ?? parseSharedProductText(url)?.url ?? null
  if (!targetUrl) return null

  const titleText =
    parsedText?.title || (parsedText?.url ? title : text || title)
  const combined = parseSharedProductText(`${titleText} ${targetUrl}`)
  return {
    url: targetUrl,
    title:
      parsedText?.title ||
      combined?.title ||
      cleanSharedTitle(title).slice(0, 120),
  }
}

function amazonImagePath(value: string) {
  try {
    const url = new URL(value)
    if (url.hostname.toLowerCase() !== "m.media-amazon.com") return null
    const match = /^(.*\/images\/I\/[^/]+?)(?:\._[^/]+_)?(\.[^./]+)$/.exec(
      url.pathname
    )
    if (!match) return null
    return { url, base: match[1], extension: match[2] }
  } catch {
    return null
  }
}

export function normalizeAmazonImageUrl(value: string, size = 500) {
  const parsed = amazonImagePath(value)
  if (!parsed) return value
  return `${parsed.url.origin}${parsed.base}._AC_SL${size}_${parsed.extension}${parsed.url.search}`
}

export function getOriginalAmazonImageUrl(value: string) {
  const parsed = amazonImagePath(value)
  if (!parsed) return value
  return `${parsed.url.origin}${parsed.base}${parsed.extension}${parsed.url.search}`
}

export function getAmazonProductData(asin: string): null {
  // TODO: Use an official Amazon API or paid product-data service; never scrape Amazon.
  void asin
  return null
}
