import * as THREE from "three"

export interface SuitTextures {
  head: THREE.CanvasTexture
  torso: THREE.CanvasTexture
  blueLimb: THREE.CanvasTexture
  redLimb: THREE.CanvasTexture
  redPlain: THREE.CanvasTexture
  shadow: THREE.CanvasTexture
}

type Ctx2D = CanvasRenderingContext2D

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("2D canvas is unavailable")
  return { canvas, ctx }
}

function finish(
  canvas: HTMLCanvasElement,
  options: { wrapS?: boolean; wrapT?: boolean } = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  if (options.wrapS) texture.wrapS = THREE.RepeatWrapping
  if (options.wrapT) texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

/** Fine weave speckle so the flat suit colours read like stretch fabric up close. */
function addFabricNoise(ctx: Ctx2D, width: number, height: number, dots: number, alpha: number) {
  for (let i = 0; i < dots; i++) {
    const x = Math.random() * width
    const y = Math.random() * height
    const size = Math.random() < 0.8 ? 1 : 2
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(0,0,0,${alpha * (0.5 + Math.random() * 0.7)})`
      : `rgba(255,255,255,${alpha * (0.35 + Math.random() * 0.5)})`
    ctx.fillRect(x, y, size, size)
  }
}

/** Tiling web pattern: meridian lines plus sagging cross arcs (wraps on both axes). */
function drawTilingWeb(
  ctx: Ctx2D,
  width: number,
  height: number,
  opts: { cols: number; rows: number; color: string; lineWidth: number; sag: number },
) {
  const { cols, rows, color, lineWidth, sag } = opts
  const colW = width / cols
  const rowH = height / rows
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = "round"

  for (let c = 0; c <= cols; c++) {
    const x = c * colW
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }

  for (let r = 0; r <= rows; r++) {
    const y = r * rowH
    for (let c = 0; c < cols; c++) {
      const x0 = c * colW
      const x1 = x0 + colW
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.quadraticCurveTo((x0 + x1) / 2, y + sag, x1, y)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Radial web with spokes and inward-sagging rings, like the mask pattern. */
function drawRadialWeb(
  ctx: Ctx2D,
  cx: number,
  cy: number,
  maxRadius: number,
  opts: { spokes: number; ringGap: number; color: string; lineWidth: number; sag: number },
) {
  const { spokes, ringGap, color, lineWidth, sag } = opts
  const step = (Math.PI * 2) / spokes
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = "round"

  for (let i = 0; i < spokes; i++) {
    const angle = i * step
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(angle) * maxRadius * 0.04, cy + Math.sin(angle) * maxRadius * 0.04)
    ctx.lineTo(cx + Math.cos(angle) * maxRadius, cy + Math.sin(angle) * maxRadius)
    ctx.stroke()
  }

  for (let radius = ringGap; radius <= maxRadius; radius += ringGap) {
    ctx.beginPath()
    for (let i = 0; i < spokes; i++) {
      const a0 = i * step
      const a1 = (i + 1) * step
      const x0 = cx + Math.cos(a0) * radius
      const y0 = cy + Math.sin(a0) * radius
      const x1 = cx + Math.cos(a1) * radius
      const y1 = cy + Math.sin(a1) * radius
      const am = (a0 + a1) / 2
      const rm = radius * sag
      const xm = cx + Math.cos(am) * rm
      const ym = cy + Math.sin(am) * rm
      if (i === 0) ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo(xm, ym, x1, y1)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** Classic chest emblem: compact body with four pairs of angular legs. */
function drawSpider(ctx: Ctx2D, cx: number, cy: number, s: number, color = "#08080c") {
  ctx.save()
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  const ellipse = (x: number, y: number, rx: number, ry: number) => {
    ctx.beginPath()
    ctx.ellipse(cx + x * s, cy + y * s, rx * s, ry * s, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ellipse(0, -0.27, 0.14, 0.23)
  ellipse(0, 0.01, 0.115, 0.155)
  ellipse(0, 0.22, 0.085, 0.095)

  ctx.lineWidth = s * 0.07
  const leg = (sx: number, startX: number, startY: number, cx1: number, cy1: number, endX: number, endY: number) => {
    ctx.beginPath()
    ctx.moveTo(cx + sx * startX * s, cy + startY * s)
    ctx.quadraticCurveTo(cx + sx * cx1 * s, cy + cy1 * s, cx + sx * endX * s, cy + endY * s)
    ctx.stroke()
  }
  for (const sx of [-1, 1]) {
    leg(sx, 0.07, -0.12, 0.34, -0.5, 0.5, -0.6)
    leg(sx, 0.09, -0.02, 0.45, -0.24, 0.61, -0.27)
    leg(sx, 0.09, 0.08, 0.45, 0.1, 0.61, 0.35)
    leg(sx, 0.06, 0.2, 0.34, 0.34, 0.45, 0.64)
  }
  ctx.restore()
}

function createHeadTexture(): THREE.CanvasTexture {
  const W = 1024
  const H = 512
  const { canvas, ctx } = makeCanvas(W, H)

  const base = ctx.createLinearGradient(0, 0, 0, H)
  base.addColorStop(0, "#e42b3a")
  base.addColorStop(0.5, "#c81726")
  base.addColorStop(1, "#930c18")
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)

  const faceGlow = ctx.createRadialGradient(512, 248, 24, 512, 248, 340)
  faceGlow.addColorStop(0, "rgba(255,150,150,0.24)")
  faceGlow.addColorStop(0.55, "rgba(255,70,80,0.06)")
  faceGlow.addColorStop(1, "rgba(255,0,0,0)")
  ctx.fillStyle = faceGlow
  ctx.fillRect(0, 0, W, H)

  addFabricNoise(ctx, W, H, 900, 0.05)

  const backOpts = { spokes: 12, ringGap: 46, color: "rgba(92,6,14,0.72)", lineWidth: 3.2, sag: 0.86 }
  drawRadialWeb(ctx, 0, 262, 340, backOpts)
  drawRadialWeb(ctx, W, 262, 340, backOpts)

  drawRadialWeb(ctx, 512, 258, 520, {
    spokes: 20,
    ringGap: 44,
    color: "rgba(86,5,13,0.85)",
    lineWidth: 3.6,
    sag: 0.87,
  })

  const sides = ctx.createLinearGradient(0, 0, W, 0)
  sides.addColorStop(0, "rgba(46,0,7,0.4)")
  sides.addColorStop(0.16, "rgba(46,0,7,0)")
  sides.addColorStop(0.84, "rgba(46,0,7,0)")
  sides.addColorStop(1, "rgba(46,0,7,0.4)")
  ctx.fillStyle = sides
  ctx.fillRect(0, 0, W, H)

  const topShade = ctx.createLinearGradient(0, 0, 0, H)
  topShade.addColorStop(0, "rgba(255,255,255,0.12)")
  topShade.addColorStop(0.35, "rgba(255,255,255,0)")
  topShade.addColorStop(1, "rgba(40,0,6,0.22)")
  ctx.fillStyle = topShade
  ctx.fillRect(0, 0, W, H)

  return finish(canvas, { wrapS: true })
}

function createTorsoTexture(): THREE.CanvasTexture {
  const W = 1024
  const H = 1024
  const { canvas, ctx } = makeCanvas(W, H)

  // Blue under-suit base
  const blue = ctx.createLinearGradient(0, 0, 0, H)
  blue.addColorStop(0, "#2c5ee4")
  blue.addColorStop(0.55, "#1d48c4")
  blue.addColorStop(1, "#143294")
  ctx.fillStyle = blue
  ctx.fillRect(0, 0, W, H)
  drawTilingWeb(ctx, W, H, { cols: 18, rows: 16, color: "rgba(8,16,66,0.55)", lineWidth: 3, sag: 18 })
  addFabricNoise(ctx, W, H, 1800, 0.05)

  // Red panels: collar/shoulders, front torso, and back
  const topBand = H * 0.21
  const red = new Path2D()
  red.rect(0, 0, W, topBand)
  red.moveTo(W * 0.295, topBand)
  red.lineTo(W * 0.705, topBand)
  red.lineTo(W * 0.68, H)
  red.lineTo(W * 0.32, H)
  red.closePath()
  red.moveTo(0, topBand)
  red.lineTo(W * 0.145, topBand)
  red.lineTo(W * 0.165, H)
  red.lineTo(0, H)
  red.closePath()
  red.moveTo(W, topBand)
  red.lineTo(W * 0.855, topBand)
  red.lineTo(W * 0.835, H)
  red.lineTo(W, H)
  red.closePath()

  ctx.save()
  ctx.clip(red)
  const redGradient = ctx.createLinearGradient(0, 0, 0, H)
  redGradient.addColorStop(0, "#e82f3e")
  redGradient.addColorStop(0.45, "#c81827")
  redGradient.addColorStop(1, "#930c18")
  ctx.fillStyle = redGradient
  ctx.fillRect(0, 0, W, H)

  drawTilingWeb(ctx, W, H, { cols: 16, rows: 14, color: "rgba(70,4,10,0.82)", lineWidth: 3.6, sag: 20 })

  const chestGlow = ctx.createRadialGradient(512, 400, 30, 512, 400, 320)
  chestGlow.addColorStop(0, "rgba(255,150,150,0.2)")
  chestGlow.addColorStop(0.6, "rgba(255,90,96,0.05)")
  chestGlow.addColorStop(1, "rgba(255,0,0,0)")
  ctx.fillStyle = chestGlow
  ctx.fillRect(0, 0, W, H)

  // Front emblem + wrapped back emblems (slightly narrowed for the cylindrical UV wrap)
  ctx.save()
  ctx.translate(512, 420)
  ctx.scale(0.84, 1)
  drawSpider(ctx, 0, 0, 146)
  ctx.restore()
  ctx.save()
  ctx.translate(0, 430)
  ctx.scale(0.84, 1)
  drawSpider(ctx, 0, 0, 126)
  ctx.restore()
  ctx.save()
  ctx.translate(W, 430)
  ctx.scale(0.84, 1)
  drawSpider(ctx, 0, 0, 126)
  ctx.restore()
  ctx.restore()

  // Side + bottom shading for depth
  const sideShade = ctx.createLinearGradient(0, 0, W, 0)
  sideShade.addColorStop(0, "rgba(0,0,20,0.3)")
  sideShade.addColorStop(0.12, "rgba(0,0,20,0)")
  sideShade.addColorStop(0.88, "rgba(0,0,20,0)")
  sideShade.addColorStop(1, "rgba(0,0,20,0.3)")
  ctx.fillStyle = sideShade
  ctx.fillRect(0, 0, W, H)

  const bottomShade = ctx.createLinearGradient(0, H * 0.7, 0, H)
  bottomShade.addColorStop(0, "rgba(0,0,15,0)")
  bottomShade.addColorStop(1, "rgba(0,0,15,0.28)")
  ctx.fillStyle = bottomShade
  ctx.fillRect(0, 0, W, H)

  return finish(canvas, { wrapS: true })
}

function createBlueLimbTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const { canvas, ctx } = makeCanvas(W, H)
  const base = ctx.createLinearGradient(0, 0, 0, H)
  base.addColorStop(0, "#2a55d8")
  base.addColorStop(0.5, "#1b42b4")
  base.addColorStop(1, "#132d8a")
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)
  drawTilingWeb(ctx, W, H, { cols: 4, rows: 4, color: "rgba(8,14,58,0.68)", lineWidth: 4, sag: 30 })
  addFabricNoise(ctx, W, H, 800, 0.05)
  const shade = ctx.createLinearGradient(0, 0, W, 0)
  shade.addColorStop(0, "rgba(0,0,30,0.25)")
  shade.addColorStop(0.35, "rgba(0,0,30,0)")
  shade.addColorStop(0.7, "rgba(255,255,255,0.06)")
  shade.addColorStop(1, "rgba(0,0,30,0.2)")
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
  return finish(canvas, { wrapS: true, wrapT: true })
}

function createRedLimbTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const { canvas, ctx } = makeCanvas(W, H)
  const base = ctx.createLinearGradient(0, 0, 0, H)
  base.addColorStop(0, "#e32737")
  base.addColorStop(0.5, "#c41625")
  base.addColorStop(1, "#960d19")
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)
  drawTilingWeb(ctx, W, H, { cols: 4, rows: 4, color: "rgba(62,3,9,0.82)", lineWidth: 4.2, sag: 30 })
  addFabricNoise(ctx, W, H, 700, 0.05)
  const shade = ctx.createLinearGradient(0, 0, W, 0)
  shade.addColorStop(0, "rgba(30,0,4,0.28)")
  shade.addColorStop(0.35, "rgba(30,0,4,0)")
  shade.addColorStop(0.7, "rgba(255,220,220,0.07)")
  shade.addColorStop(1, "rgba(30,0,4,0.22)")
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
  return finish(canvas, { wrapS: true, wrapT: true })
}

function createRedPlainTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const { canvas, ctx } = makeCanvas(W, H)
  const base = ctx.createLinearGradient(0, 0, W, H)
  base.addColorStop(0, "#df2636")
  base.addColorStop(0.55, "#c01423")
  base.addColorStop(1, "#960d18")
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)
  addFabricNoise(ctx, W, H, 650, 0.07)
  const shade = ctx.createLinearGradient(0, 0, W, H)
  shade.addColorStop(0, "rgba(255,200,200,0.1)")
  shade.addColorStop(0.5, "rgba(255,200,200,0)")
  shade.addColorStop(1, "rgba(30,0,4,0.2)")
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
  return finish(canvas, { wrapS: true, wrapT: true })
}

function createShadowTexture(): THREE.CanvasTexture {
  const S = 256
  const { canvas, ctx } = makeCanvas(S, S)
  const g = ctx.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2)
  g.addColorStop(0, "rgba(0,0,0,0.62)")
  g.addColorStop(0.55, "rgba(0,0,0,0.28)")
  g.addColorStop(1, "rgba(0,0,0,0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createSuitTextures(): SuitTextures {
  return {
    head: createHeadTexture(),
    torso: createTorsoTexture(),
    blueLimb: createBlueLimbTexture(),
    redLimb: createRedLimbTexture(),
    redPlain: createRedPlainTexture(),
    shadow: createShadowTexture(),
  }
}
