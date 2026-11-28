import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Routes, useLocation } from "react-router-dom"
import type { Location } from "react-router-dom"

const COLUMNS = 10
const ROWS = 14
const COVER_MS = 650
const REVEAL_MS = 650

// Profile, list and settings share one section so moving between them only
// gets the soft fade-and-slide, not the full-screen pixel wipe.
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

// Fixed pseudo-random scatter so cells dissolve in a pixelated, uneven order.
const CELL_DELAYS = Array.from(
  { length: COLUMNS * ROWS },
  (_, index) => (index * 7919) % 421
)

function PixelWipe({ phase }: { phase: "cover" | "reveal" }) {
  return (
    <div
      aria-hidden="true"
      className="pixel-wipe"
      data-phase={phase}
      style={{
        gridTemplateColumns: `repeat(${COLUMNS}, 1fr)`,
        gridTemplateRows: `repeat(${ROWS}, 1fr)`,
      }}
    >
      {CELL_DELAYS.map((delay, index) => (
        <span key={index} style={{ animationDelay: `${delay}ms` }} />
      ))}
    </div>
  )
}

export function PageTransitionRoutes({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [displayed, setDisplayed] = useState<Location>(location)
  const [phase, setPhase] = useState<"idle" | "cover" | "reveal">("idle")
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
      setDisplayed(location)
      return
    }
    setPhase("cover")
    const swap = window.setTimeout(() => {
      setDisplayed(location)
      setPhase("reveal")
    }, COVER_MS)
    const done = window.setTimeout(() => setPhase("idle"), COVER_MS + REVEAL_MS)
    return () => {
      window.clearTimeout(swap)
      window.clearTimeout(done)
    }
  }, [location])

  return (
    <>
      <Routes location={displayed}>{children}</Routes>
      {phase !== "idle" && <PixelWipe key={phase} phase={phase} />}
    </>
  )
}
