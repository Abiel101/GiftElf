import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Routes, useLocation } from "react-router-dom"
import type { Location } from "react-router-dom"

// Pixels build up from the bottom, the page swaps underneath, then they clear top to bottom.
const IN_MS = 650
const HOLD_MS = 100
const OUT_MS = 650
const SWAP_MS = IN_MS
const TOTAL_MS = IN_MS + HOLD_MS + OUT_MS

// Profile, list and settings share one section so moving between them only
// gets the soft fade-and-slide, not the full-screen intro overlay.
function sectionOf(pathname: string) {
  if (pathname.startsWith("/profile") || pathname.startsWith("/list")) {
    return "profile"
  }
  if (pathname.startsWith("/family") || pathname.startsWith("/team-ups")) {
    return "family"
  }
  return "tree"
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function PixelOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const width = window.innerWidth
    const height = window.innerHeight
    const dpr = window.devicePixelRatio || 1
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    const size = Math.max(24, Math.round(Math.max(width, height) / 22))
    const cols = Math.ceil(width / size)
    const rows = Math.ceil(height / size)
    const jitter = Array.from({ length: cols * rows }, () => Math.random())
    const style = getComputedStyle(canvas)
    const color = style.getPropertyValue("--app-via-target").trim() || "#c8102e"

    // Position along the sweep direction (0 = leading edge) plus per-cell randomness.
    const threshold = (row: number, index: number, fromBottom: boolean) => {
      const lead = fromBottom ? rows - 1 - row : row
      return (lead / rows) * 0.6 + jitter[index] * 0.4
    }

    const start = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const elapsed = now - start
      const entering = elapsed < IN_MS + HOLD_MS
      const t = entering
        ? Math.min(elapsed / IN_MS, 1)
        : Math.min((elapsed - IN_MS - HOLD_MS) / OUT_MS, 1)
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = color
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const index = row * cols + col
          const visible = entering
            ? t >= threshold(row, index, true)
            : t < threshold(row, index, false)
          if (visible) ctx.fillRect(col * size, row * size, size + 1, size + 1)
        }
      }
      if (elapsed < TOTAL_MS) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <canvas aria-hidden="true" className="page-pixel-overlay" ref={canvasRef} />
  )
}

export function PageTransitionRoutes({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [displayed, setDisplayed] = useState<Location>(location)
  const [playing, setPlaying] = useState(false)
  const displayedRef = useRef(displayed)

  useEffect(() => {
    displayedRef.current = displayed
  }, [displayed])

  useEffect(() => {
    const current = displayedRef.current
    if (location === current) return
    if (
      sectionOf(location.pathname) === sectionOf(current.pathname) ||
      prefersReducedMotion()
    ) {
      setPlaying(false)
      setDisplayed(location)
      return
    }
    setPlaying(true)
    const swap = window.setTimeout(() => setDisplayed(location), SWAP_MS)
    const done = window.setTimeout(() => setPlaying(false), TOTAL_MS)
    return () => {
      window.clearTimeout(swap)
      window.clearTimeout(done)
    }
  }, [location])

  return (
    <>
      <Routes location={displayed}>{children}</Routes>
      {playing && <PixelOverlay />}
    </>
  )
}
