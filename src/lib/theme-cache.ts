// Remembers the last applied theme so the next launch paints it immediately
// instead of flashing the default red while family data loads.
const KEY = "giftelf:visual-theme"

export type CachedTheme = {
  theme: string
  properties?: Record<string, string>
  meta?: string
  nav?: string
}

type ThemeCache = Partial<Record<"tree" | "other", CachedTheme>>

export function themeKindForPath(pathname: string) {
  return pathname === "/" || pathname.startsWith("/tree") ? "tree" : "other"
}

function readAll(): ThemeCache {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as ThemeCache
  } catch {
    return {}
  }
}

export function readThemeCache(pathname: string) {
  return readAll()[themeKindForPath(pathname)]
}

export function writeThemeCache(pathname: string, value: CachedTheme) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...readAll(), [themeKindForPath(pathname)]: value })
    )
  } catch {
    // Storage can be unavailable (private mode); the cache is optional.
  }
}

export function clearThemeCache() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}

export function applyCachedThemeToDocument() {
  const cached = readThemeCache(window.location.pathname)
  if (!cached) {
    // Neutral colors until the real theme loads, instead of flashing the default red.
    document.documentElement.dataset.appTheme = "loading"
    return
  }
  document.documentElement.dataset.appTheme = cached.theme
  if (cached.meta) {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", cached.meta)
  }
}
