import assert from "node:assert/strict"
import test from "node:test"

import {
  canonicalizeAmazonUrl,
  extractAmazonAsin,
  getOriginalAmazonImageUrl,
  isAmazonShortUrl,
  normalizeAmazonImageUrl,
  parseShareTarget,
  parseSharedProductText,
  resolveAmazonShortUrl,
} from "../src/lib/product-links.ts"
import {
  isBlockedHostname,
  secureImageUrl,
  validateImageMetadata,
} from "../src/lib/image-validation.ts"

test("extracts ASINs from Amazon product URL formats and strips tracking", () => {
  assert.equal(
    extractAmazonAsin("https://www.amazon.com/dp/b012345678?tag=tracking"),
    "B012345678"
  )
  assert.deepEqual(
    canonicalizeAmazonUrl(
      "https://www.amazon.ca/gp/product/B012345678/ref=share?tag=tracking"
    ),
    {
      asin: "B012345678",
      canonicalUrl: "https://amazon.ca/dp/B012345678",
    }
  )
  assert.equal(
    canonicalizeAmazonUrl("https://amazon.com/dp/B012345678?ref=abc")
      ?.canonicalUrl,
    "https://amazon.com/dp/B012345678"
  )
})

test("resolves Amazon short links through at most five redirect steps", async () => {
  assert.equal(isAmazonShortUrl("https://a.co/d/example"), true)
  let requests = 0
  const resolved = await resolveAmazonShortUrl(
    "https://amzn.to/example",
    async (url) => {
      requests += 1
      assert.match(url, /^https:\/\/(?:amzn\.to|a\.co)\//)
      return requests === 1
        ? "https://a.co/second"
        : "https://www.amazon.ca/dp/B012345678?tag=tracking"
    }
  )
  assert.equal(requests, 2)
  assert.equal(resolved, "https://www.amazon.ca/dp/B012345678?tag=tracking")

  requests = 0
  await assert.rejects(
    resolveAmazonShortUrl("https://a.co/start", async () => {
      requests += 1
      return `https://amzn.to/${requests}`
    }),
    /redirected too many times/
  )
  assert.equal(requests, 5)
})

test("splits a shared product title from its URL and removes boilerplate", () => {
  assert.deepEqual(
    parseSharedProductText(
      'Check out this item on Amazon! "Cozy blanket" https://amzn.to/example'
    ),
    {
      title: "Cozy blanket",
      url: "https://amzn.to/example",
    }
  )
})

test("parses separate PWA share title and URL parameters", () => {
  assert.deepEqual(
    parseShareTarget({
      title: "Wooden cup",
      text: "",
      url: "https://amazon.ca/dp/B012345678",
    }),
    {
      title: "Wooden cup",
      url: "https://amazon.ca/dp/B012345678",
    }
  )
})

test("validates image MIME type, size, and blocks private hosts", () => {
  assert.deepEqual(validateImageMetadata("image/jpeg", 500), {
    valid: true,
    error: null,
  })
  assert.equal(validateImageMetadata("image/bmp", 500).valid, true)
  assert.equal(validateImageMetadata("text/html", 500).valid, false)
  assert.equal(validateImageMetadata("image/svg+xml", 500).valid, false)
  assert.equal(
    validateImageMetadata("image/png", 10 * 1024 * 1024).valid,
    false
  )
  assert.equal(
    validateImageMetadata("image/png", 10 * 1024 * 1024 + 1).valid,
    false
  )
  assert.equal(isBlockedHostname("localhost"), true)
  assert.equal(isBlockedHostname("10.2.3.4"), true)
  assert.equal(isBlockedHostname("192.168.1.1"), true)
  assert.equal(isBlockedHostname("::ffff:127.0.0.1"), true)
  assert.equal(isBlockedHostname("fd00::1"), true)
  assert.equal(isBlockedHostname("images.example.com"), false)
  assert.equal(
    secureImageUrl("http://images.example.com/picture.jpg"),
    "https://images.example.com/picture.jpg"
  )
})

test("normalizes Amazon image sizes and can strip size parameters", () => {
  const image = "https://m.media-amazon.com/images/I/abc123._AC_SY300_.jpg?x=1"
  assert.equal(
    normalizeAmazonImageUrl(image),
    "https://m.media-amazon.com/images/I/abc123._AC_SL500_.jpg?x=1"
  )
  assert.equal(
    getOriginalAmazonImageUrl(image),
    "https://m.media-amazon.com/images/I/abc123.jpg?x=1"
  )
})
