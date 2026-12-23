"use client"

import dynamic from "next/dynamic"
import { AnimatePresence, motion } from "framer-motion"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  OBSERVED_SECTIONS,
  SpiderAnimationController,
} from "./animation-controller"

const SpiderCanvas = dynamic(() => import("./SpiderCanvas"), { ssr: false })

const GREETED_KEY = "portfolio-spider-greeted"
const DWELL_MS = 2000
const SCROLL_SETTLE_MS = 420
/** px per ms — a quick flick rather than ordinary reading-scroll momentum */
const FAST_SCROLL_VELOCITY = 3.0
const FAST_SCROLL_MIN_DELTA = 200
/** Floor for inter-event time so coalesced wheel ticks in one frame still read as fast */
const MIN_SCROLL_INTERVAL_MS = 32

/**
 * Floating overlay for the spider hero. It owns all DOM-facing behaviour
 * (pointer, scroll velocity, IntersectionObserver sections, speech bubble) and hands
 * everything to the SpiderAnimationController, which drives the 3D rig through GSAP.
 */
export function InteractiveSpiderMan() {
  const sayRef = useRef<(text: string, durationMs?: number) => void>(() => {})
  const bubbleTimer = useRef(0)
  const firstVisitRef = useRef<boolean | null>(null)
  const [controller] = useState(() => {
    const instance = new SpiderAnimationController({
      onSay: (text, durationMs) => sayRef.current(text, durationMs),
    })
    return instance
  })
  const [ready, setReady] = useState(false)
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null)

  const handleReady = useCallback(() => setReady(true), [])

  const say = useCallback((text: string, durationMs = 4400) => {
    setBubble({ id: Date.now(), text })
    window.clearTimeout(bubbleTimer.current)
    bubbleTimer.current = window.setTimeout(() => setBubble(null), durationMs)
  }, [])
  sayRef.current = say

  useEffect(() => {
    return () => window.clearTimeout(bubbleTimer.current)
  }, [])

  useEffect(() => {
    if (!ready) return

    controller.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    /* ---------- cursor tracking ---------- */
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      controller.pointer.x = (event.clientX / window.innerWidth) * 2 - 1
      controller.pointer.y = (event.clientY / window.innerHeight) * 2 - 1
    }
    const resetPointer = () => {
      controller.pointer.x = 0
      controller.pointer.y = 0
    }
    window.addEventListener("pointermove", onPointerMove, { passive: true })
    document.addEventListener("mouseleave", resetPointer)
    window.addEventListener("blur", resetPointer)

    /* ---------- scroll: look direction, fast-scroll surprise, dwell timer ---------- */
    let lastY = window.scrollY
    let lastTime = performance.now()
    let settleTimer = 0
    let dwellTimer = 0

    const armDwell = () => {
      window.clearTimeout(dwellTimer)
      controller.setDwell(false)
      dwellTimer = window.setTimeout(() => controller.setDwell(true), DWELL_MS)
    }

    const handleScroll = () => {
      const y = window.scrollY
      const now = performance.now()
      const deltaY = y - lastY
      const deltaT = Math.max(now - lastTime, 8)
      lastY = y
      lastTime = now
      if (Math.abs(deltaY) < 1) return

      controller.setScrollLook(deltaY > 0 ? 1 : -1)
      armDwell()

      const velocity = Math.abs(deltaY) / Math.max(deltaT, MIN_SCROLL_INTERVAL_MS)
      if (velocity > FAST_SCROLL_VELOCITY && Math.abs(deltaY) > FAST_SCROLL_MIN_DELTA) {
        controller.reactToFastScroll()
      }

      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => controller.setScrollLook(0), SCROLL_SETTLE_MS)
    }
    window.addEventListener("scroll", handleScroll, { passive: true })

    /* ---------- section detection through a thin band at 42% of the viewport ---------- */
    const sections = OBSERVED_SECTIONS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => Boolean(el),
    )
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) controller.setSection(entry.target.id)
        }
      },
      { rootMargin: "-42% 0px -58% 0px", threshold: 0 },
    )
    sections.forEach((el) => observer.observe(el))

    /* ---------- first visit greeting (ref keeps this safe under dev Strict Mode) ---------- */
    if (firstVisitRef.current === null) {
      let first = true
      try {
        first = window.sessionStorage.getItem(GREETED_KEY) !== "1"
        if (first) window.sessionStorage.setItem(GREETED_KEY, "1")
      } catch {
        // Storage can be unavailable; still greet once per load.
      }
      firstVisitRef.current = first
    }

    if (firstVisitRef.current) {
      controller.startGreeting()
    } else {
      controller.showIdle()
    }
    armDwell()

    return () => {
      window.removeEventListener("pointermove", onPointerMove)
      document.removeEventListener("mouseleave", resetPointer)
      window.removeEventListener("blur", resetPointer)
      window.removeEventListener("scroll", handleScroll)
      observer.disconnect()
      window.clearTimeout(settleTimer)
      window.clearTimeout(dwellTimer)
      window.clearTimeout(bubbleTimer.current)
      controller.dispose()
    }
  }, [controller, ready])

  return (
    <div className="pointer-events-none fixed bottom-3 right-3 z-40 flex select-none flex-col items-end gap-1 sm:bottom-5 sm:right-5">
      <AnimatePresence mode="wait">
        {bubble && (
          <motion.div
            key={bubble.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="relative mr-1 max-w-[min(70vw,236px)] rounded-2xl border border-border/60 bg-background/85 px-3.5 py-2 text-[13px] font-medium leading-snug text-foreground shadow-[0_10px_30px_-10px_rgba(255,60,80,0.5)] backdrop-blur-md sm:text-sm"
          >
            {bubble.text}
            <span className="absolute -bottom-1.5 right-[82px] h-3 w-3 rotate-45 rounded-[2px] border-b border-r border-border/60 bg-background/85 sm:right-[104px] md:right-[132px]" />
          </motion.div>
        )}
      </AnimatePresence>

      <div
        role="img"
        aria-label="Animated 3D Spider-Man hero that gestures as you explore the portfolio"
        className="relative h-[238px] w-[190px] sm:h-[302px] sm:w-[240px] md:h-[371px] md:w-[295px]"
      >
        <SpiderCanvas controller={controller} onReady={handleReady} />
      </div>

      <a
        href="https://sketchfab.com/3d-models/rigged-spider-man-3d-model-free-download-a84d93e9a85d4a09ac4794532c84286c"
        target="_blank"
        rel="noopener noreferrer"
        className="pointer-events-auto mr-1 text-[10px] leading-none text-foreground/40 transition-colors hover:text-foreground/80"
      >
        3D model: arjunpkrishna · CC BY 4.0
      </a>
    </div>
  )
}

export default InteractiveSpiderMan
