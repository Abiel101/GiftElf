import { useEffect, useRef } from "react"

import type { TreeThemeDef } from "@/lib/tree-theme"

type TreePixelPhase = "idle" | "cover" | "reveal"

type TreePixelTransitionProps = {
  animateOnMount: boolean
  phase: TreePixelPhase
  palette: TreeThemeDef
  onCovered: () => void
  onRevealed: () => void
}

const DURATION_MS = 380

export function TreePixelTransition({
  animateOnMount,
  phase,
  palette,
  onCovered,
  onRevealed,
}: TreePixelTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const paletteRef = useRef(palette)
  const onCoveredRef = useRef(onCovered)
  const onRevealedRef = useRef(onRevealed)
  const hasPlayedRef = useRef(false)

  useEffect(() => {
    paletteRef.current = palette
    onCoveredRef.current = onCovered
    onRevealedRef.current = onRevealed
  }, [onCovered, onRevealed, palette])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    const initialAnimation =
      phase === "idle" && animateOnMount && !hasPlayedRef.current

    if (!canvas || !context) {
      if (phase === "cover") onCoveredRef.current()
      else if (phase === "reveal") onRevealedRef.current()
      return
    }

    if (phase === "idle" && !initialAnimation) {
      context.clearRect(0, 0, canvas.width, canvas.height)
      return
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      hasPlayedRef.current = true
      if (phase === "cover") onCoveredRef.current()
      else onRevealedRef.current()
      return
    }

    const scene = canvas.parentElement
    const tree = scene?.querySelector<HTMLElement>(".tree-main .family-tree")
    if (!scene || !tree) {
      if (phase === "cover") onCoveredRef.current()
      else onRevealedRef.current()
      return
    }

    const sceneBounds = scene.getBoundingClientRect()
    const treeBounds = tree.getBoundingClientRect()
    const width = sceneBounds.width
    const height = sceneBounds.height
    const dpr = window.devicePixelRatio || 1
    canvas.width = width * dpr
    canvas.height = height * dpr
    context.setTransform(dpr, 0, 0, dpr, 0, 0)

    const left = treeBounds.left - sceneBounds.left
    const top = treeBounds.top - sceneBounds.top
    const cellSize = Math.max(8, Math.round(treeBounds.width / 38))
    const cols = Math.ceil(treeBounds.width / cellSize)
    const rows = Math.ceil(treeBounds.height / cellSize)
    const jitter = Array.from({ length: cols * rows }, (_, index) => {
      const value = Math.sin(index * 127.1 + 311.7) * 43758.5453
      return value - Math.floor(value)
    })
    const start = performance.now()
    let frame = 0

    const drawPhase = (
      currentPhase: "cover" | "reveal",
      phaseStart: number
    ) => {
      const draw = (now: number) => {
        const progress = Math.min((now - phaseStart) / DURATION_MS, 1)
        const currentPalette = paletteRef.current
        context.clearRect(0, 0, width, height)

        for (let row = 0; row < rows; row++) {
          const normalizedY = (row + 0.5) / rows
          const halfWidth =
            normalizedY < 0.82 ? 0.06 + (normalizedY / 0.82) * 0.44 : 0.075
          const tier = Math.min(3, Math.floor((normalizedY / 0.82) * 4))

          for (let col = 0; col < cols; col++) {
            const normalizedX = (col + 0.5) / cols
            if (Math.abs(normalizedX - 0.5) > halfWidth) continue

            const index = row * cols + col
            const sweep = currentPhase === "cover" ? rows - 1 - row : row
            const threshold = (sweep / rows) * 0.65 + jitter[index] * 0.35
            const visible =
              currentPhase === "cover"
                ? progress >= threshold
                : progress < threshold
            if (!visible) continue

            context.fillStyle =
              normalizedY >= 0.82
                ? currentPalette.trunk
                : currentPalette.tiers[tier]
            context.fillRect(
              left + col * cellSize,
              top + row * cellSize,
              cellSize + 1,
              cellSize + 1
            )
          }
        }

        if (progress < 1) {
          frame = requestAnimationFrame(draw)
        } else if (initialAnimation && currentPhase === "cover") {
          drawPhase("reveal", performance.now())
        } else if (currentPhase === "cover") {
          onCoveredRef.current()
        } else if (!initialAnimation) {
          onRevealedRef.current()
        }
      }

      frame = requestAnimationFrame(draw)
    }

    if (initialAnimation) hasPlayedRef.current = true
    drawPhase(initialAnimation || phase === "cover" ? "cover" : "reveal", start)
    return () => cancelAnimationFrame(frame)
  }, [animateOnMount, phase])

  return (
    <canvas
      aria-hidden="true"
      className="tree-pixel-transition"
      ref={canvasRef}
    />
  )
}
