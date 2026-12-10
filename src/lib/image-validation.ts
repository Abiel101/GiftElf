export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

function ipv4Bytes(value: string) {
  const parts = value.split(".")
  if (
    parts.length !== 4 ||
    parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)
  ) {
    return null
  }
  return parts.map(Number)
}

function ipv6Groups(value: string) {
  const normalized = value.toLowerCase().split("%")[0]
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":")
    const bytes = ipv4Bytes(normalized.slice(lastColon + 1))
    if (!bytes) return null
    const mapped = `${((bytes[0] << 8) | bytes[1]).toString(16)}:${((bytes[2] << 8) | bytes[3]).toString(16)}`
    value = `${normalized.slice(0, lastColon)}:${mapped}`
  } else {
    value = normalized
  }

  const halves = value.split("::")
  if (halves.length > 2) return null
  const left = halves[0] ? halves[0].split(":") : []
  const right = halves[1] ? halves[1].split(":") : []
  if (halves.length === 1 && left.length !== 8) return null
  const missing = 8 - left.length - right.length
  if (missing < 0 || (halves.length === 2 && missing < 1)) return null
  const groups = [
    ...left,
    ...Array(halves.length === 2 ? missing : 0).fill("0"),
    ...right,
  ]
  if (
    groups.length !== 8 ||
    groups.some((group) => !/^[a-f0-9]{1,4}$/.test(group))
  ) {
    return null
  }
  return groups.map((group) => Number.parseInt(group, 16))
}

export function isBlockedIpAddress(value: string) {
  const address = value.replace(/^\[|\]$/g, "")
  const ipv4 = ipv4Bytes(address)
  if (ipv4) {
    const [a, b, c] = ipv4
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    )
  }

  const groups = ipv6Groups(address)
  if (!groups) return true
  const first = groups[0]
  const mappedIpv4 =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff
  const ipv4Compatible = groups.slice(0, 6).every((group) => group === 0)
  if (mappedIpv4 || ipv4Compatible) {
    const ipv4Address = [
      groups[6] >> 8,
      groups[6] & 255,
      groups[7] >> 8,
      groups[7] & 255,
    ].join(".")
    return isBlockedIpAddress(ipv4Address)
  }
  return (
    groups.every((group) => group === 0) ||
    (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) ||
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xff00) === 0xff00 ||
    (first === 0x2001 && groups[1] === 0x0db8)
  )
}

export function isBlockedHostname(hostname: string) {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    ((host.includes(":") || /^\d+(?:\.|$)/.test(host)) &&
      isBlockedIpAddress(host))
  )
}

export function validateImageMetadata(
  contentType: string | null,
  contentLength: number | null
) {
  if (!contentType?.toLowerCase().startsWith("image/")) {
    return { valid: false, error: "The image link must point to an image." }
  }
  if (contentType.toLowerCase() === "image/svg+xml") {
    return { valid: false, error: "SVG images are not supported." }
  }
  if (contentLength !== null && contentLength >= MAX_IMAGE_BYTES) {
    return { valid: false, error: "Images must be smaller than 10 MB." }
  }
  return { valid: true, error: null }
}

export function secureImageUrl(value: string) {
  try {
    const url = new URL(value.trim())
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) {
      return null
    }
    if (url.protocol === "http:") url.protocol = "https:"
    return url.toString()
  } catch {
    return null
  }
}
