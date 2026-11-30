/**
 * 🎨 CAN YOU SEE IT, ON WHAT IT'S REALLY SITTING ON?
 *
 * 🧾 Chaos Cache, November 2026: the PIN sheet ("Whose cards? / open my
 * collection") was a TRANSLUCENT box (black at 30%) on a TRANSLUCENT backdrop
 * (black at 70%) on the page. In the dark themes that happened to come out
 * dark-on-dark-enough. In a light theme the ink was dark too, so dark words
 * landed on a muddy grey made of three layers, and the page behind bled
 * through. Ren found it live, in the release build, the week of a demo. A
 * check that looks at one element's own background can't see this: the
 * colour the eye gets is every layer under that point, mixed.
 *
 * So this check works out, for every piece of text, the colour that is
 * actually painted under it: it asks the browser what is stacked at that
 * point (`elementsFromPoint`) and mixes every background from the bottom up,
 * with each layer's transparency and opacity. Then WCAG 2 AA:
 *
 *   text        4.5:1, or 3:1 for large text (24px, or 18.66px bold)      1.4.3
 *   placeholder the same, against the box it's in                        1.4.3
 *   fields      a text box, select or textarea must stand out from what's
 *               around it at 3:1: its border, or its fill                  1.4.11
 *   focus       the focus ring (outline or box-shadow) at 3:1 against what
 *               it's drawn on. A ring the eye can't find is no ring.       1.4.11 / 2.4.13
 *
 * Things it is honest about:
 *   - text over a PICTURE (a url() background) can't be judged by a colour
 *     sum; it's listed in the report as "check by eye", never passed.
 *   - a GRADIENT is judged at its worst stop, not its average.
 *   - text COVERED by something else (the page behind an open dialog) is not
 *     meant to be read right now, so it's left alone, not failed.
 *   - disabled controls are exempt (WCAG says so); mark anything else you
 *     mean (a logo, a decorative watermark) with data-contrast-ok.
 *   - a layer with pointer-events: none is invisible to elementsFromPoint,
 *     so a scrim drawn that way isn't mixed in. Rare, but now you know.
 *
 * Works through same- and cross-origin iframes (each visible frame is
 * measured in its own document). Text below the fold is scrolled to and
 * measured; the page's scroll position is put back afterwards.
 *
 * Pair it with inEveryTheme() to run it in every theme your app has, with
 * each popup open: a theme is a different app as far as contrast goes.
 */
import type { Frame, Page } from '@playwright/test'
import { CATALOGUE } from './catalogue'
import { finish, firstSentence, newReport, notApplicable, resolvePlatforms, type CommonOptions, type Finding, type Report } from './report'

export interface ContrastOptions extends CommonOptions {
  /** only look inside this selector (in the main frame; iframes inside it are included) */
  within?: string
  /** which parts to run (default all four) */
  skip?: ('text' | 'placeholders' | 'fields' | 'focus')[]
  /** a selector for things you have checked by eye and mean (default '[data-contrast-ok]') */
  ignore?: string
  /** look inside iframes too (default true) */
  frames?: boolean
  /** most Tab presses for the focus part (default 60) */
  maxTabs?: number
  /** how many example texts to name per failing colour pair (default 4) */
  examples?: number
}

const CHECK = 'contrastCheck'
const why = (id: string) => firstSentence(CATALOGUE.find((c) => c.id === id)!.why)
const PLATFORMS = ['web-desktop', 'web-mobile', 'desktop-shell'] as const

/** one measurement, as it comes back from the page */
export interface Measured {
  part: 'text' | 'placeholder' | 'field' | 'focus'
  /** the words, or the control's name */
  words: string
  /** a short CSS-ish path, for finding it */
  path: string
  fg: string
  bg: string
  ratio: number
  need: number
  /** true when it can't be judged by a colour sum (a picture under it, gradient text) */
  unsure?: string
}

/**
 * 🧪 Everything below runs INSIDE the page (it's serialised by Playwright),
 * so it can't use anything from this file's scope. One function, all helpers
 * inside it.
 */
function measureInPage(a: { within: string | null; ignore: string; parts: string[]; mode: 'static' | 'focus' }): Measured[] {
  type RGBA = [number, number, number, number]
  const cv = document.createElement('canvas')
  cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true })!
  const cache = new Map<string, RGBA>()
  /** any CSS colour the browser can compute (rgb, rgba, color(srgb …), oklch…) → rgba 0-255 + alpha 0-1 */
  const parse = (s: string): RGBA => {
    const hit = cache.get(s)
    if (hit) return hit
    let out: RGBA = [0, 0, 0, 0]
    const m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
    if (m) {
      const al = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
      out = [+m[1], +m[2], +m[3], al]
    } else if (s && s !== 'transparent') {
      cx.clearRect(0, 0, 1, 1)
      cx.fillStyle = '#000'
      cx.fillStyle = s
      cx.fillRect(0, 0, 1, 1)
      const d = cx.getImageData(0, 0, 1, 1).data
      out = d[3] ? [d[0], d[1], d[2], d[3] / 255] : [0, 0, 0, 0]
    }
    cache.set(s, out)
    return out
  }
  const over = (top: RGBA, under: RGBA, alpha = top[3]): RGBA => [
    top[0] * alpha + under[0] * (1 - alpha),
    top[1] * alpha + under[1] * (1 - alpha),
    top[2] * alpha + under[2] * (1 - alpha),
    1,
  ]
  const lum = (c: RGBA) => {
    const f = (v: number) => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }
  const ratio = (x: RGBA, y: RGBA) => {
    const [p, q] = [lum(x), lum(y)]
    return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05)
  }
  const hex = (c: RGBA) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

  const opacityCache = new Map<Element, number>()
  const opacityOf = (el: Element | null): number => {
    if (!el) return 1
    const c = opacityCache.get(el)
    if (c !== undefined) return c
    const v = parseFloat(getComputedStyle(el).opacity || '1') * opacityOf(el.parentElement)
    opacityCache.set(el, v)
    return v
  }

  /** the colours a layer paints: its background colour, then any gradient stops on top */
  const layerOf = (el: Element) => {
    const cs = getComputedStyle(el)
    const op = opacityOf(el)
    const bg = parse(cs.backgroundColor)
    const img = cs.backgroundImage
    const stops: RGBA[] = []
    let picture = false
    if (img && img !== 'none') {
      if (/url\(/.test(img)) picture = true
      for (const g of img.match(/(rgba?|color|oklch|oklab|lab|lch|hsla?|hwb)\([^()]*(\([^()]*\)[^()]*)*\)/g) ?? []) stops.push(parse(g))
    }
    return { bg, op, stops, picture }
  }

  /**
   * 🧱 the colour(s) under a point, mixed from the bottom of the stack up to
   * (and including) `upTo`. Returns every variant a gradient could make
   * (darkest and lightest kept), and whether a picture is in there unmasked.
   */
  const groundAt = (x: number, y: number, upTo: Element | null, include: boolean) => {
    const stack = document.elementsFromPoint(x, y)
    let i = upTo ? stack.indexOf(upTo) : -1
    let layers: Element[]
    if (i < 0 && upTo) {
      // not hit-testable here (pointer-events: none, or the point missed): use its ancestors
      layers = []
      for (let e: Element | null = include ? upTo : upTo.parentElement; e; e = e.parentElement) layers.push(e)
    } else {
      layers = stack.slice(i < 0 ? 0 : include ? i : i + 1)
    }
    // 🖼️ the CANVAS: the root's background paints the whole window, even below the end of
    // <body>'s box (and when <html> has none, <body>'s propagates up to it). A point under a
    // fixed dialog is often outside body's box entirely, so it never shows up in the stack;
    // starting from white there was the first bug this check's own proof suite caught.
    const de = document.documentElement
    const rootLayer = parse(getComputedStyle(de).backgroundColor)[3] > 0 || getComputedStyle(de).backgroundImage !== 'none' ? de : document.body
    let variants: RGBA[] = [[255, 255, 255, 1]]
    let picture = false
    if (rootLayer) {
      const L = layerOf(rootLayer)
      if (L.bg[3] > 0) variants = [over(L.bg, variants[0], L.bg[3])]
      if (L.picture) picture = true
    }
    // the root's own box is the canvas we just painted; don't mix it in twice
    layers = layers.filter((e) => e !== de && e !== rootLayer)
    for (let k = layers.length - 1; k >= 0; k--) {
      const L = layerOf(layers[k])
      const a = L.bg[3] * L.op
      if (a > 0) {
        variants = variants.map((v) => over(L.bg, v, a))
        if (a >= 0.999) picture = false
      }
      if (L.picture) picture = true
      if (L.stops.length) {
        const next: RGBA[] = []
        for (const v of variants) for (const s of L.stops) next.push(over(s, v, s[3] * L.op))
        next.sort((p, q) => lum(p) - lum(q))
        variants = next.length > 2 ? [next[0], next[next.length - 1]] : next
        if (L.stops.every((s) => s[3] * L.op >= 0.999)) picture = false
      }
    }
    return { variants, picture }
  }

  /** is the point painted over by something that isn't `el` (or inside it)? Then it's covered: not for reading now */
  const covered = (x: number, y: number, el: Element) => {
    const stack = document.elementsFromPoint(x, y)
    const i = stack.findIndex((s) => s === el || s.contains(el))
    if (i < 0) return false
    for (let k = 0; k < i; k++) {
      const s = stack[k]
      if (el.contains(s)) continue
      const L = layerOf(s)
      if (L.bg[3] * L.op > 0.02 || L.stops.length || L.picture) return true
    }
    return false
  }

  const root = (a.within && document.querySelector(a.within)) || document.body
  if (!root) return []
  const skipEl = (el: Element) =>
    !!el.closest(a.ignore) ||
    !!el.closest('[disabled], [aria-disabled="true"], fieldset:disabled') ||
    !!el.closest('svg, script, style, noscript, template')
  const pathOf = (el: Element) => {
    const bits: string[] = []
    for (let e: Element | null = el; e && bits.length < 3 && e !== document.body; e = e.parentElement) {
      const id = e.id ? `#${e.id}` : ''
      const cls = typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
      bits.unshift(`${e.tagName.toLowerCase()}${id}${cls}`)
    }
    return bits.join(' > ')
  }
  // a box is named by its label (it has no text of its own), then aria-label, placeholder, title
  const nameOf = (el: HTMLElement) => {
    const lab = (el as HTMLInputElement).labels?.[0]
    const own = lab ? [...lab.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ') || lab.textContent : ''
    return (el.getAttribute('aria-label') || (own ?? '').trim() || el.textContent?.trim() || (el as HTMLInputElement).placeholder || el.getAttribute('title') || el.tagName.toLowerCase())
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50)
  }
  const largeText = (cs: CSSStyleDeclaration) => {
    const px = parseFloat(cs.fontSize)
    const w = parseInt(cs.fontWeight, 10) || 400
    return px >= 24 || (px >= 18.66 && w >= 700)
  }
  const vw = innerWidth
  const vh = innerHeight
  const inView = (r: DOMRect) => r.top >= 0 && r.left >= 0 && r.bottom <= vh && r.right <= vw
  const out: Measured[] = []

  // ── 🎯 focus: just the element that has focus right now ──
  if (a.mode === 'focus') {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body || !root.contains(el) || !el.matches(':focus-visible')) return []
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    let ring: RGBA | null = null
    let reach = 0
    const ow = parseFloat(cs.outlineWidth) || 0
    const oc = parse(cs.outlineColor)
    if (cs.outlineStyle === 'auto' && ow > 0) {
      // the browser's own ring: Chrome draws it two-tone (dark AND light), so it shows on any
      // background, but its colours aren't in the computed style. Say so; don't guess.
      out.push({ part: 'focus', words: nameOf(el), path: pathOf(el), fg: '', bg: '', ratio: 0, need: 3, unsure: "it uses the browser's own focus ring (outline: auto)" })
      return out
    }
    // a TRANSPARENT outline is no ring at all: it's Tailwind's outline-none, kept for Windows
    // high-contrast mode. Look for a box-shadow ring instead.
    if (cs.outlineStyle !== 'none' && ow > 0 && oc[3] > 0.05) {
      ring = oc
      reach = (parseFloat(cs.outlineOffset) || 0) + ow / 2
    } else if (cs.boxShadow && cs.boxShadow !== 'none') {
      // only RING-shaped shadows count (no offset, no blur, a spread): a soft drop shadow
      // isn't a focus ring. With a ring-offset (Tailwind ring + ring-offset), the outermost
      // layer is the ring a person sees; the inner one is the gap.
      let best = -1
      for (const layer of cs.boxShadow.split(/,(?![^(]*\))/)) {
        const col = layer.match(/(rgba?|color|oklch|oklab|hsla?)\([^)]*\)/)
        const nums = layer.replace(col?.[0] ?? '', '').match(/-?[\d.]+px/g)?.map(parseFloat) ?? []
        const [dx = 0, dy = 0, blur = 0, spread = 0] = nums
        if (!col || layer.includes('inset') || dx || dy || blur > 0.5 || spread <= 0) continue
        const c = parse(col[0])
        if (c[3] < 0.05) continue
        if (spread > best) [best, ring, reach] = [spread, c, spread / 2]
      }
    }
    if (!ring) return [] // no outline or shadow: a11ySmoke's "looks the same focused" covers that
    // the ring sits OUTSIDE the box: judge it against what's painted just outside the left edge
    const x = Math.max(0, r.left - reach)
    const y = r.top + r.height / 2
    const g = groundAt(x, y, null, true)
    const worst = g.variants.map((v) => ({ v, r: ratio(over(ring!, v), v) })).sort((p, q) => p.r - q.r)[0]
    out.push({ part: 'focus', words: nameOf(el), path: pathOf(el), fg: hex(over(ring, worst.v)), bg: hex(worst.v), ratio: Math.round(worst.r * 100) / 100, need: 3 })
    return out
  }

  const sx = scrollX
  const sy = scrollY
  const visit = (el: Element, rect: DOMRect): DOMRect | null => {
    if (inView(rect)) return rect
    el.scrollIntoView({ block: 'center', inline: 'center' })
    const r2 = el.getBoundingClientRect()
    return inView(r2) || (r2.top >= 0 && r2.top < vh && r2.left >= 0 && r2.left < vw) ? r2 : null
  }

  // ── 🔤 text ──
  if (a.parts.includes('text')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const seen = new Set<Element>()
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (!/[\p{L}\p{N}]/u.test(t)) continue // emoji and punctuation paint their own colours
      const el = n.parentElement
      if (!el || seen.has(el) || skipEl(el)) continue
      seen.add(el)
      const cs = getComputedStyle(el)
      if (cs.visibility !== 'visible' || opacityOf(el) < 0.05) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      let rect = [...range.getClientRects()].find((q) => q.width > 2 && q.height > 2)
      if (!rect) continue
      const moved = visit(el, rect)
      if (!moved) continue
      rect = [...range.getClientRects()].find((q) => q.width > 2 && q.height > 2) ?? moved
      const x = rect.left + Math.min(rect.width / 2, 6)
      const y = rect.top + rect.height / 2
      if (covered(x, y, el)) continue
      const fgRaw = parse(cs.color)
      const fill = (cs as unknown as Record<string, string>).webkitTextFillColor
      const clipText = (cs as unknown as Record<string, string>).webkitBackgroundClip === 'text' || cs.backgroundClip === 'text'
      const g = groundAt(x, y, el, true)
      const need = largeText(cs) ? 3 : 4.5
      const fgAlpha = (fill && parse(fill)[3] === 0 ? 0 : fgRaw[3]) * opacityOf(el)
      const unsure = clipText || fgAlpha === 0 ? 'the text is painted with a gradient or picture' : g.picture ? 'it sits on a picture' : undefined
      const worst = g.variants
        .map((v) => {
          const fg = over(fgRaw, v, fgAlpha)
          return { v, fg, r: ratio(fg, v) }
        })
        .sort((p, q) => p.r - q.r)[0]
      out.push({ part: 'text', words: t.slice(0, 60), path: pathOf(el), fg: hex(worst.fg), bg: hex(worst.v), ratio: Math.round(worst.r * 100) / 100, need, unsure })
    }
  }

  // ── 🔡 placeholders, 🔲 field boundaries ──
  const fields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="image"]):not([type="submit"]):not([type="button"]):not([type="reset"]), textarea, select',
  )
  for (const f of fields) {
    if (skipEl(f)) continue
    const cs = getComputedStyle(f)
    let r = f.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || cs.visibility !== 'visible' || opacityOf(f) < 0.05) continue
    const moved = visit(f, r)
    if (!moved) continue
    r = moved
    const x = r.left + Math.min(r.width / 2, 12)
    const y = r.top + r.height / 2
    if (covered(x, y, f)) continue
    const inside = groundAt(x, y, f, true)
    if (a.parts.includes('placeholders') && 'placeholder' in f && f.placeholder && !f.value) {
      const ph = parse(getComputedStyle(f, '::placeholder').color)
      const worst = inside.variants.map((v) => ({ v, fg: over(ph, v, ph[3] * opacityOf(f)), r: 0 })).map((q) => ({ ...q, r: ratio(q.fg, q.v) })).sort((p, q) => p.r - q.r)[0]
      out.push({ part: 'placeholder', words: f.placeholder.slice(0, 60), path: pathOf(f), fg: hex(worst.fg), bg: hex(worst.v), ratio: Math.round(worst.r * 100) / 100, need: largeText(cs) ? 3 : 4.5, unsure: inside.picture ? 'it sits on a picture' : undefined })
    }
    if (a.parts.includes('fields')) {
      /** how well `el` stands out from what's under it, through its border or its fill (worst gradient variant) */
      const edge = (el: Element) => {
        const ecs = getComputedStyle(el)
        const fill = groundAt(x, y, el, true).variants[0]
        const around = groundAt(x, y, el, false)
        let best = 0
        let bestFg: RGBA = [0, 0, 0, 1]
        let bestBg: RGBA = around.variants[0]
        for (const v of around.variants) {
          let here = ratio(fill, v)
          let fgHere: RGBA = fill
          for (const side of ['top', 'right', 'bottom', 'left']) {
            const w = parseFloat(ecs.getPropertyValue(`border-${side}-width`)) || 0
            const st = ecs.getPropertyValue(`border-${side}-style`)
            if (w < 1 || st === 'none' || st === 'hidden') continue
            const bc = over(parse(ecs.getPropertyValue(`border-${side}-color`)), v)
            const br = ratio(bc, v)
            if (br > here) [here, fgHere] = [br, bc]
          }
          if (best === 0 || here < best) [best, bestFg, bestBg] = [here, fgHere, v]
        }
        return { best, bestFg, bestBg, picture: around.picture }
      }
      let e = edge(f)
      // 💊 a borderless box inside a pill (a search box with its icon beside it, a full-width
      // settings pill): the PILL draws
      // the frame a person looks for. Try the nearest snug wrappers before calling it lost.
      if (e.best < 3) {
        for (let w = f.parentElement, k = 0; w && k < 3 && w !== root.parentElement; w = w.parentElement, k++) {
          const wr = w.getBoundingClientRect()
          // a wrapper frames THIS box only if it's about one line tall and holds no other control
          // (a full-width pill is still the frame; a toolbar of three boxes isn't)
          const others = [...w.querySelectorAll('input:not([type="hidden"]), select, textarea, button')].filter((o) => o !== f)
          if (wr.height > r.height * 2.5 + 8 || others.length) break
          const we = edge(w)
          if (we.best > e.best) e = we
          if (e.best >= 3) break
        }
      }
      out.push({ part: 'field', words: nameOf(f as HTMLElement), path: pathOf(f), fg: hex(e.bestFg), bg: hex(e.bestBg), ratio: Math.round(e.best * 100) / 100, need: 3, unsure: e.picture ? 'it sits on a picture' : undefined })
    }
  }
  scrollTo(sx, sy)
  return out
}

/** every frame we should measure: the main one, and each visible iframe (cross-origin too) */
async function framesToMeasure(page: Page, within: string | null, wantFrames: boolean): Promise<{ frame: Frame; within: string | null; label: string }[]> {
  const out: { frame: Frame; within: string | null; label: string }[] = [{ frame: page.mainFrame(), within, label: '' }]
  if (!wantFrames) return out
  for (const fr of page.frames()) {
    if (fr === page.mainFrame()) continue
    try {
      const host = await fr.frameElement()
      const box = await host.boundingBox()
      if (!box || box.width < 10 || box.height < 10) continue
      if (within) {
        const inScope = await host.evaluate((el, w) => !!(el as Element).closest(w), within)
        if (!inScope) continue
      }
      const title = (await host.getAttribute('title')) ?? (await host.getAttribute('name')) ?? fr.url()
      out.push({ frame: fr, within: null, label: `[frame: ${title}] ` })
    } catch {
      /* detached mid-look: nothing to measure */
    }
  }
  return out
}

/** the raw numbers, if you want to make your own decisions (contrastCheck uses this) */
export async function measureContrast(page: Page, opts: Pick<ContrastOptions, 'within' | 'skip' | 'ignore' | 'frames'> = {}): Promise<Measured[]> {
  const skip = new Set(opts.skip ?? [])
  const parts = ['text', 'placeholders', 'fields'].filter((p) => !skip.has(p as 'text'))
  const all: Measured[] = []
  for (const f of await framesToMeasure(page, opts.within ?? null, opts.frames !== false)) {
    const got = await f.frame.evaluate(measureInPage, { within: f.within, ignore: opts.ignore ?? '[data-contrast-ok]', parts, mode: 'static' as const })
    for (const m of got) all.push({ ...m, path: f.label + m.path })
  }
  return all
}

const PART_CASE: Record<Measured['part'], string> = {
  text: 'color-contrast-layers',
  placeholder: 'color-contrast-layers',
  field: 'ui-boundary-contrast',
  focus: 'focus-ring-contrast',
}

export async function contrastCheck(page: Page, opts: ContrastOptions = {}): Promise<Report> {
  const report = newReport(CHECK, resolvePlatforms(opts))
  const na = notApplicable('contrast', [...PLATFORMS], report.platforms)
  if (na) {
    report.skipped.push({ check: CHECK, reason: `${na}. A web check can't see a native screen; see the manual checklist.` })
    return finish(report, opts)
  }
  const skip = new Set(opts.skip ?? [])
  const measured = await measureContrast(page, opts)

  // ── 🎯 focus rings: Tab through, measure each focused thing (no clicks, so an open dialog stays open) ──
  if (!skip.has('focus')) {
    const seen = new Set<string>()
    let firstKey = ''
    for (let i = 0; i < (opts.maxTabs ?? 60); i++) {
      await page.keyboard.press('Tab')
      const got = await page.evaluate(measureInPage, { within: opts.within ?? null, ignore: opts.ignore ?? '[data-contrast-ok]', parts: [], mode: 'focus' as const })
      if (!got.length) continue
      const key = got[0].path + '|' + got[0].words
      if (key === firstKey) break // all the way round
      firstKey ||= key
      if (seen.has(key)) continue
      seen.add(key)
      measured.push(got[0])
    }
    if (!seen.size) report.skipped.push({ check: CHECK, reason: 'focus: Tab never landed on anything with a visible outline or ring in scope (a11ySmoke checks whether focus shows at all)' })
  }

  // group failures by part + colour pair, so one bad token is one finding with examples, not 300
  const groups = new Map<string, Measured[]>()
  const unsure: Measured[] = []
  let ok = 0
  for (const m of measured) {
    if (m.unsure) {
      unsure.push(m)
      continue
    }
    if (m.ratio >= m.need) {
      ok++
      continue
    }
    const k = `${m.part}|${m.fg}|${m.bg}|${m.need}`
    groups.set(k, [...(groups.get(k) ?? []), m])
  }
  report.passed += ok
  const ex = opts.examples ?? 4
  for (const ms of groups.values()) {
    const m = ms[0]
    const more = ms.length > ex ? ` (and ${ms.length - ex} more with the same colours)` : ''
    const names = ms.slice(0, ex).map((q) => `"${q.words}"`).join(', ')
    const what = `${m.fg} on ${m.bg}: ${m.ratio}:1, needs ${m.need}:1`
    const id = PART_CASE[m.part]
    const human =
      m.part === 'field'
        ? `The box ${names}${more} barely stands out from what's around it (${what}, counting its border and its fill). ${why(id)}`
        : m.part === 'focus'
          ? `The focus ring on ${names}${more} is hard to see against what it's drawn on (${what}). ${why(id)}`
          : `The ${m.part === 'placeholder' ? 'placeholder' : 'text'} ${names}${more} is hard to see on what is really painted under it, every layer mixed (${what}). ${why(id)}`
    const f: Finding = { check: CHECK, caseId: id, where: `${m.part}: ${m.path}`, what, human }
    report.findings.push(f)
  }
  if (unsure.length) {
    report.skipped.push({
      check: CHECK,
      reason: `contrast: ${unsure.length} piece(s) can't be judged by a colour sum, so check these by eye: ${unsure
        .slice(0, 5)
        .map((u) => `"${u.words}" (${u.unsure})`)
        .join(', ')}`,
    })
  }
  if (!measured.length) report.skipped.push({ check: CHECK, reason: 'contrast: no visible text, boxes or focus rings in scope, so nothing was measured (this is not a pass)' })
  return finish(report, opts)
}

// ─────────────────────────────── 🎨 every theme ───────────────────────────────

export interface Theme {
  /** what to call it in a finding, e.g. "light" */
  name: string
  /** put the page in this theme (and wait for it to settle, if it needs to) */
  apply: (page: Page) => Promise<void>
}

/**
 * Themes that are a class on one element (`<body class="theme-light">`),
 * the most common way: swaps the class in place, so an open dialog stays
 * open while the theme changes under it. '' = no class (the default theme).
 */
export function themesByClass(names: string[], o: { on?: string; prefix?: string } = {}): Theme[] {
  const on = o.on ?? 'body'
  const prefix = o.prefix ?? 'theme-'
  return names.map((n) => ({
    name: n || 'default',
    apply: async (page: Page) => {
      await page.evaluate(
        ([sel, pre, cls]) => {
          const el = document.querySelector(sel)
          if (!el) throw new Error(`themesByClass: nothing matches ${sel}`)
          for (const c of [...el.classList]) if (c.startsWith(pre)) el.classList.remove(c)
          if (cls) el.classList.add(pre + cls)
        },
        [on, prefix, n] as const,
      )
      await page.waitForTimeout(60) // one frame or two, for anything that listens and re-themes
    },
  }))
}

/** Themes that are an attribute (`<html data-theme="dark">`). '' removes it. */
export function themesByAttribute(attr: string, values: string[], on = 'html'): Theme[] {
  return values.map((v) => ({
    name: v || 'default',
    apply: async (page: Page) => {
      await page.evaluate(
        ([sel, at, val]) => {
          const el = document.querySelector(sel)
          if (!el) throw new Error(`themesByAttribute: nothing matches ${sel}`)
          if (val) el.setAttribute(at, val)
          else el.removeAttribute(at)
        },
        [on, attr, v] as const,
      )
      await page.waitForTimeout(60)
    },
  }))
}

/** The operating system's light and dark (prefers-color-scheme). */
export function themesByColorScheme(): Theme[] {
  return (['light', 'dark'] as const).map((s) => ({ name: s, apply: async (page: Page) => page.emulateMedia({ colorScheme: s }) }))
}

/**
 * Run a check (or several) once per theme, and get ONE report back where every
 * finding says which theme it was in. The check runs with throwOnFindings off;
 * this report throws at the end (unless you said not to), so one run tells you
 * every theme's problems, not just the first theme's.
 *
 *   await inEveryTheme(page, themesByClass(['', 'light', 'glitter']), (p) => contrastCheck(p, { within: '[role=dialog]' }))
 */
export async function inEveryTheme(
  page: Page,
  themes: Theme[],
  run: (page: Page, theme: Theme) => Promise<Report | Report[]>,
  opts: CommonOptions & { label?: string } = {},
): Promise<Report> {
  const report = newReport(opts.label ? `inEveryTheme (${opts.label})` : 'inEveryTheme', resolvePlatforms(opts))
  if (!themes.length) {
    report.skipped.push({ check: report.check, reason: 'no themes were given, so nothing was checked' })
    return finish(report, opts)
  }
  for (const t of themes) {
    await t.apply(page)
    let got: Report | Report[]
    try {
      got = await run(page, t)
    } catch (e) {
      const r = (e as Error & { report?: Report }).report
      if (!r) throw e
      got = r
    }
    for (const r of Array.isArray(got) ? got : [got]) {
      report.passed += r.passed
      for (const f of r.findings) report.findings.push({ ...f, where: `[${t.name}] ${f.where}`, human: `In the ${t.name} theme: ${f.human}` })
      for (const s of r.skipped) report.skipped.push({ ...s, reason: `[${t.name}] ${s.reason}` })
    }
  }
  return finish(report, opts)
}
