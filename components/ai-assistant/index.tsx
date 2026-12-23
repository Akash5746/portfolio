"use client"

import dynamic from "next/dynamic"
import { AnimatePresence, motion } from "framer-motion"
import { useCallback, useEffect, useRef, useState } from "react"
import type { AssistantInput, GestureName } from "./types"

const AssistantCanvas = dynamic(() => import("./assistant-canvas"), { ssr: false })

const GREETED_KEY = "portfolio-ai-assistant-greeted"
const DWELL_MS = 2000
const SCROLL_SETTLE_MS = 420

const SECTION_SCRIPT: Record<string, { gesture: GestureName; line: string; hold: number }> = {
  experience: { gesture: "point", line: "Here's my experience!", hold: 3800 },
  projects: { gesture: "present", line: "Take a look at my projects!", hold: 3600 },
  skills: { gesture: "thumbsUp", line: "Here's my toolkit!", hold: 3400 },
  contact: { gesture: "contact", line: "Let's connect!", hold: 3800 },
}

const SECTION_IDS = ["home", "about", "experience", "projects", "skills", "education", "contact"]

export default function AiAssistant() {
  const inputRef = useRef<AssistantInput>({
    gesture: "idle",
    gestureId: 0,
    dwell: false,
    pointer: { x: 0, y: 0 },
    reducedMotion: false,
  })
  const bubbleTimer = useRef(0)
  const firstVisitRef = useRef<boolean | null>(null)
  const [ready, setReady] = useState(false)
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null)

  const handleReady = useCallback(() => setReady(true), [])

  const say = useCallback((text: string, duration = 4400) => {
    setBubble({ id: Date.now(), text })
    window.clearTimeout(bubbleTimer.current)
    bubbleTimer.current = window.setTimeout(() => setBubble(null), duration)
  }, [])

  useEffect(() => {
    if (!ready) return
    const input = inputRef.current
    input.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    // --- Cursor tracking for gaze + head follow
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      input.pointer.x = (event.clientX / window.innerWidth) * 2 - 1
      input.pointer.y = (event.clientY / window.innerHeight) * 2 - 1
    }
    const resetPointer = () => {
      input.pointer.x = 0
      input.pointer.y = 0
    }
    window.addEventListener("pointermove", onPointerMove, { passive: true })
    document.addEventListener("mouseleave", resetPointer)
    window.addEventListener("blur", resetPointer)

    // --- Gesture sequencing
    let holdTimer = 0
    const playGesture = (gesture: GestureName, hold: number) => {
      input.gesture = gesture
      input.gestureId += 1
      window.clearTimeout(holdTimer)
      if (hold > 0) {
        holdTimer = window.setTimeout(() => {
          if (input.gesture === gesture) {
            input.gesture = "idle"
            input.gestureId += 1
          }
        }, hold)
      }
    }

    // --- Section detection
    const sections = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => Boolean(el),
    )
    const detectSection = () => {
      const probe = window.innerHeight * 0.42
      for (const el of sections) {
        const rect = el.getBoundingClientRect()
        if (rect.top <= probe && rect.bottom > probe) return el.id
      }
      return null
    }

    let currentSection = detectSection()
    let announcedSection: string | null = null
    let introActive = false
    let lastY = window.scrollY
    let lastDirection: "down" | "up" | null = null
    let settleTimer = 0
    let dwellTimer = 0
    let introTimer = 0

    const armDwell = () => {
      window.clearTimeout(dwellTimer)
      input.dwell = false
      dwellTimer = window.setTimeout(() => {
        input.dwell = true
      }, DWELL_MS)
    }

    const announceSection = () => {
      const script = currentSection ? SECTION_SCRIPT[currentSection] : undefined
      if (script && currentSection !== announcedSection) {
        announcedSection = currentSection
        playGesture(script.gesture, script.hold)
        say(script.line, Math.min(script.hold + 700, 4700))
      } else if (!script) {
        announcedSection = currentSection
      }
    }

    const handleScroll = () => {
      const y = window.scrollY
      const delta = y - lastY
      if (Math.abs(delta) < 1.5) return
      lastY = y

      const detected = detectSection()
      if (detected !== currentSection) {
        currentSection = detected
      }
      armDwell()

      if (introActive) return

      const direction = delta > 0 ? "down" : "up"
      if (direction !== lastDirection) {
        lastDirection = direction
        playGesture(direction === "down" ? "lookDown" : "lookUp", 0)
      }

      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => {
        lastDirection = null
        if (input.gesture === "lookDown" || input.gesture === "lookUp") {
          input.gesture = "idle"
          input.gestureId += 1
        }
        if (!introActive) announceSection()
      }, SCROLL_SETTLE_MS)
    }

    window.addEventListener("scroll", handleScroll, { passive: true })

    // --- First visit greeting. The decision lives in a ref because dev Strict Mode
    // tears the effect down and re-runs it after the storage key is already set.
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
    const firstVisit = firstVisitRef.current

    if (firstVisit) {
      introActive = true
      playGesture("wave", 4200)
      say("Hey there! Welcome to my portfolio!", 4700)
      introTimer = window.setTimeout(() => {
        introActive = false
        armDwell()
        announceSection()
      }, 4300)
    } else {
      introTimer = window.setTimeout(() => announceSection(), 900)
    }
    armDwell()

    return () => {
      window.removeEventListener("scroll", handleScroll)
      window.removeEventListener("pointermove", onPointerMove)
      document.removeEventListener("mouseleave", resetPointer)
      window.removeEventListener("blur", resetPointer)
      window.clearTimeout(holdTimer)
      window.clearTimeout(settleTimer)
      window.clearTimeout(dwellTimer)
      window.clearTimeout(introTimer)
      window.clearTimeout(bubbleTimer.current)
      input.dwell = false
      input.gesture = "idle"
      input.gestureId += 1
    }
  }, [ready, say])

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
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative mr-1 max-w-[min(70vw,230px)] rounded-2xl border border-border/60 bg-background/85 px-3.5 py-2 text-[13px] font-medium leading-snug text-foreground shadow-[0_10px_30px_-10px_rgba(56,189,248,0.55)] backdrop-blur-md sm:text-sm"
          >
            {bubble.text}
            <span className="absolute -bottom-1.5 right-[84px] h-3 w-3 rotate-45 rounded-[2px] border-b border-r border-border/60 bg-background/85 sm:right-[100px] md:right-[112px]" />
          </motion.div>
        )}
      </AnimatePresence>

      <div
        role="img"
        aria-label="Floating 3D AI assistant that gestures as you explore the portfolio"
        className="relative h-[222px] w-[200px] sm:h-[266px] sm:w-[240px] md:h-[305px] md:w-[275px]"
      >
        <AssistantCanvas inputRef={inputRef} onReady={handleReady} />
      </div>
    </div>
  )
}
