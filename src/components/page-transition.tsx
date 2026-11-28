import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Routes, useLocation } from "react-router-dom"
import type { Location } from "react-router-dom"

import { PixelLogo, PixelTree } from "@/components/pixel-art"

// The overlay fades in, the page swaps underneath, then it fades out.
const SWAP_MS = 400
const TOTAL_MS = 1900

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

function IntroOverlay() {
  return (
    <div aria-hidden="true" className="page-intro-overlay">
      <div className="page-intro-lockup">
        <PixelLogo className="h-12 w-auto sm:h-16" shadow="#00000040" />
      </div>
      <PixelTree className="page-intro-tree" />
    </div>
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
      {playing && <IntroOverlay />}
    </>
  )
}
