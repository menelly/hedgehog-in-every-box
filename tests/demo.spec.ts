/**
 * 🦔 THE PROOF — every helper, both directions.
 *
 *   broken.html → the helper must FIND the specific planted bugs (by case id)
 *   fixed.html  → the same helper must find NOTHING, and must have actually
 *                 checked something (a check that checks nothing can't pass)
 *
 * A test that can only say "found something" isn't a test. These can end at
 * "caught it" AND at "clean".
 */
import { devices, expect, test, type Page } from '@playwright/test'
import { CATALOGUE, FLOAT_CRUMBS, hedgehog, visibleTexts, type Report } from '../src'

let n = 0
const profile = () => `t${Date.now()}-${process.pid}-${n++}`
const ids = (r: Report) => new Set(r.findings.map((f) => f.caseId))

/** what "save" means in the demo: press Save, wait for the status to settle */
async function save(page: Page) {
  await page.locator('#save').click()
  await expect(page.locator('#status')).not.toHaveText(/^$|Saving…/, { timeout: 5000 })
}
const savedOk = async (page: Page) => (await page.locator('#status').textContent())?.startsWith('Saved') ?? false

const web = hedgehog({ platforms: ['web-desktop'] })

// ─────────────────────────────── 🚶 the walk + round trips ───────────────────────────────

test('🚶 walk + round trip: CATCHES the broken form', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.walkEveryTextbox(page, { roundTrip: { save }, throwOnFindings: false })
  const found = ids(r)
  expect(found).toContain('hedgehog') // btoa() throws on 🦔
  expect(found).toContain('zwj-emoji')
  expect(found).toContain('off-screen-box') // the nickname "popover"
  expect(found).toContain('quotes-and-backslash-n') // hand-built JSON: save fails, nothing comes back
  expect(found).toContain('windows-path')
  expect(found).toContain('long-paste') // notes cut to 1,000
  // the human message says what broke and why it matters
  expect(r.findings.find((f) => f.caseId === 'hedgehog')!.human).toBe(
    'After "🦔" (a hedgehog 🦔) went into the "Name" box, the app threw an error nobody caught. Emoji live outside the basic plane: one 🦔 is TWO JavaScript characters.',
  )
  // a url box is NOT trimmed by Chromium; the walk must not accuse it (regression: we once assumed it was)
  expect(r.findings.filter((f) => f.where.startsWith('Website box') && f.what.startsWith('holds'))).toEqual([])
})

test('🚶 walk + round trip: PASSES the fixed form', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`)
  const r = await web.walkEveryTextbox(page, { roundTrip: { save } })
  expect(r.passed).toBeGreaterThan(100)
})

test('🔢 leading zeros: 00501 comes back 501 on broken, 00501 on fixed', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const bad = await web.roundTripValue(page, { box: '#zip', value: '00501', save, caseId: 'leading-zeros', throwOnFindings: false })
  expect(bad.findings[0].human).toContain('"501"')
  await page.goto(`/fixed.html?profile=${profile()}`)
  const good = await web.roundTripValue(page, { box: '#zip', value: '00501', save, caseId: 'leading-zeros' })
  expect(good.passed).toBe(1)
})

// ─────────────────────────────── 🔀 wrong field ───────────────────────────────

const mixupOpts = (url: string) => ({
  fields: { phone: '#phone', email: '#email', name: '#name', url: '#website' },
  reset: async (p: Page) => void (await p.goto(url)),
  fillValid: async (p: Page) => p.locator('#name').fill('Ren'),
  submit: async (p: Page) => p.locator('#save').click(),
  saved: async (p: Page) => {
    await p.waitForTimeout(300) // the demo server takes 150ms
    return savedOk(p)
  },
})

test('🔀 field mixup: CATCHES the broken form', async ({ page }) => {
  const r = await web.fieldMixup(page, { ...mixupOpts(`/broken.html?profile=${profile()}`), throwOnFindings: false })
  const found = ids(r)
  expect(found).toContain('address-in-phone') // refused with alert(), which some shells never show
  expect(found).toContain('phone-human-formats') // "(555) 123-4567" refused
  expect(found).toContain('url-without-scheme') // www.example.com blocks the whole form
  expect(found).not.toContain('phone-in-email') // browser email validation does say so: fair
  expect(found).toContain('plus-sign-email') // a home-made email pattern with no + in it
  expect(r.findings.find((f) => f.caseId === 'address-in-phone')!.human).toMatch(/pop-up/)
  // search wasn't pointed at anything: skipped WITH a reason, not silently missing
  expect(r.skipped.map((s) => s.reason).join('\n')).toMatch(/search box/)
})

test('🔀 field mixup: PASSES the fixed form', async ({ page }) => {
  const r = await web.fieldMixup(page, mixupOpts(`/fixed.html?profile=${profile()}`))
  expect(r.passed).toBeGreaterThanOrEqual(6)
})

test('🔀 field mixup: the "saved it silently" message reads like a person wrote it', async ({ page }) => {
  // a form with NO phone validation at all
  await page.setContent(`<form onsubmit="event.preventDefault();document.getElementById('s').textContent='Saved ✓'"><label>Phone <input id="phone"></label><button>Save</button><span id="s"></span></form>`)
  const r = await web.fieldMixup(page, {
    fields: { phone: '#phone' },
    cases: CATALOGUE.filter((c) => c.id === 'address-in-phone'),
    reset: async () => {},
    submit: async (p) => p.getByRole('button', { name: 'Save' }).click(),
    saved: async (p) => (await p.locator('#s').textContent()) === 'Saved ✓',
    throwOnFindings: false,
  })
  expect(r.findings[0].human).toBe(
    'The phone box accepted "123 Main St, Apt 4" and saved it. Autofill picks the wrong line, a thumb hits the wrong box, or you were looking at the paper, not the screen. Validate it, or at least warn.',
  )
})

// ─────────────────────────────── 👆 interaction ───────────────────────────────

test('👆 double submit: broken sends two, fixed sends one', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const bad = await web.doubleSubmit(page, { submit: '#save', request: '/api/save', throwOnFindings: false })
  expect(bad.findings[0].what).toMatch(/^2 requests/)
  await page.goto(`/fixed.html?profile=${profile()}`)
  const good = await web.doubleSubmit(page, { submit: '#save', request: '/api/save' })
  expect(good.passed).toBe(1)
})

test('👆 button mash: ten fast clicks — broken sends many, fixed sends one', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const bad = await web.doubleSubmit(page, { submit: '#save', request: '/api/save', clicks: 10, throwOnFindings: false })
  expect(bad.findings[0].caseId).toBe('button-mash')
  expect(bad.findings[0].human).toMatch(/^10 fast clicks on submit sent \d+ requests\. When login is slow/)
  await page.goto(`/fixed.html?profile=${profile()}`)
  const good = await web.doubleSubmit(page, { submit: '#save', request: '/api/save', clicks: 10 })
  expect(good.passed).toBe(1)
})

for (const which of ['broken', 'fixed'] as const) {
  test(`📅 come back tomorrow: ${which === 'broken' ? 'CATCHES the date-keyed save' : 'PASSES the stable key'}`, async ({ page }) => {
    const r = await web.comeBackTomorrow(page, {
      url: `/${which}.html?profile=${profile()}`,
      create: async (p) => {
        await p.locator('#name').fill('Hedgehog')
        await save(p)
      },
      stillThere: async (p) => {
        await p.waitForTimeout(300)
        return (await p.locator('#name').inputValue()) === 'Hedgehog'
      },
      throwOnFindings: which === 'fixed',
    })
    if (which === 'broken') expect(ids(r)).toContain('come-back-tomorrow')
    else expect(r.passed).toBe(1)
  })
}

// ─────────────────────────────── 🌀 motion ───────────────────────────────

test('🌀 motion: CATCHES the broken form', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.motionCheck(page, { throwOnFindings: false })
  const found = ids(r)
  expect(found).toContain('reduced-motion-ignored')
  expect(found).toContain('endless-cycling') // the pulse AND the carousel
  expect(r.findings.some((f) => f.what.startsWith('moved on its own'))).toBe(true)
  expect(found).toContain('layout-shift')
  expect(found).toContain('moves-under-the-pointer')
})

test('🌀 motion: PASSES the fixed form', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`)
  const r = await web.motionCheck(page)
  expect(r.passed).toBeGreaterThan(5)
})

// ─────────────────────────────── ✂️ clipping ───────────────────────────────

test('✂️ clipping: CATCHES the broken form', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.clippingCheck(page, { throwOnFindings: false })
  const found = ids(r)
  expect(found).toContain('clipped-text')
  expect(found).toContain('one-letter-per-line')
})

test('✂️ clipping: PASSES the fixed form', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`)
  const r = await web.clippingCheck(page)
  expect(r.passed).toBe(3)
})

// ─────────────────────────────── 📱 the keyboard covers the box ───────────────────────────────

// a phone, minus the browser choice (Playwright won't switch browsers inside a describe block)
const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7']

test.describe('📱 mobile keyboard (on a phone)', () => {
  test.use(pixel7)
  const phone = hedgehog({ platforms: ['web-mobile'] })

  test('CATCHES the broken form', async ({ page }) => {
    await page.goto(`/broken.html?profile=${profile()}`)
    const r = await phone.keyboardCheck(page, { throwOnFindings: false })
    const found = ids(r)
    expect(found).toContain('hundred-vh')
    expect(found).toContain('fixed-footer-under-keyboard')
  })

  test('PASSES the fixed form', async ({ page }) => {
    await page.goto(`/fixed.html?profile=${profile()}`)
    const r = await phone.keyboardCheck(page)
    expect(r.passed).toBeGreaterThan(3)
  })
})

test('🧭 profiles: the keyboard check on a DESKTOP site is skipped with a reason, not failed', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.keyboardCheck(page) // would throw if it reported anything
  expect(r.findings).toEqual([])
  expect(r.passed).toBe(0)
  expect(r.skipped[0].reason).toBe('mobile keyboard: not in profile web-desktop (applies to web-mobile, react-native)')
  expect(web.applies('mobile-keyboard')).toBe(false)
  expect(web.applies('name')).toBe(true)
})

// ─────────────────────────────── ♿ accessibility ───────────────────────────────

test('♿ a11y smoke: CATCHES the broken form', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.a11ySmoke(page, { throwOnFindings: false })
  const found = ids(r)
  expect(found).toContain('labels') // notes: placeholder only
  expect(found).toContain('keyboard-only') // the Reset div, and no focus ring
  expect(found).toContain('one-handed') // the 16px ×
  expect(found).toContain('slider-only')
  expect(found).toContain('zoom-200') // 900px fixed width
  expect(found).toContain('dark-theme-boxes')
  expect(r.findings.some((f) => /Reset.*can't be reached with the Tab key/.test(f.human))).toBe(true)
})

test('♿ a11y smoke: PASSES the fixed form (axe included)', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`)
  const r = await web.a11ySmoke(page, { axe: true })
  expect(r.passed).toBeGreaterThanOrEqual(7)
})

// ─────────────────── 🗣️ the questions accessibility should have asked ───────────────────
// Someone on r/vibecoding posted a giant "audit your app" prompt where accessibility got
// ONE line. Ren answered with the questions it should have asked. These test those.

/** a11ySmoke with only Ren's three page checks switched on */
const rensQuestions = { skip: ['names', 'keyboard', 'targets', 'sliders', 'handles', 'reflow', 'dark', 'axe'] as const }
const only = (r: Report, caseId: string) => r.findings.filter((f) => f.caseId === caseId)

test('🗣️ contrast, honorifics, pictures: CATCHES the broken form', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.a11ySmoke(page, { skip: [...rensQuestions.skip], throwOnFindings: false })

  // 🎨 the pale grey small print, with its colours and ratio, in words
  const pale = only(r, 'color-contrast')
  expect(pale.some((f) => f.where.includes('By joining') && /#bbbbbb on #ffffff: [\d.]+:1, needs 4\.5:1/.test(f.what))).toBe(true)
  expect(pale.find((f) => f.where.includes('By joining'))!.human).toMatch(/^The text "By joining, you agree to be visited by hedgehogs\." is hard to see against its background/)

  // 🎩 the title dropdown: required, no real way to pick "no title", no Mx
  const title = only(r, 'honorific-opt-out')
  expect(title.map((f) => f.what.split(' (')[0]).sort()).toEqual(['no Mx or equivalent', 'no blank or "prefer not to say" a person can choose', 'required'])
  expect(title.every((f) => f.where.startsWith('"Title *'))).toBe(true)

  // 🖼️ one picture named after its file, one with no alt at all
  const pics = only(r, 'image-alt')
  expect(pics.map((f) => f.what).sort()).toEqual(['alt is the file name: "hedgehog-logo-final-v2"', 'no alt attribute'])
})

test('🗣️ contrast, honorifics, pictures: PASSES the fixed form', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`)
  const r = await web.a11ySmoke(page, { skip: [...rensQuestions.skip], axe: true })
  expect(r.passed).toBe(3) // contrast, the title dropdown, the pictures: each actually checked
  expect(r.skipped.filter((s) => s.reason.startsWith('honorific'))).toEqual([]) // it FOUND the title field
})

test('🎩 honorifics: no title field, or a "Job title", is skipped cleanly, not failed', async ({ page }) => {
  await page.setContent(`<label for="j">Job title</label><input id="j" required><label for="b">Book title</label><select id="b" required><option>Dune</option></select>`)
  const r = await web.a11ySmoke(page, { skip: ['names', 'keyboard', 'targets', 'sliders', 'reflow', 'dark', 'axe', 'contrast', 'images'] })
  expect(r.findings).toEqual([])
  expect(r.skipped.map((s) => s.reason)).toContain('honorific: no title/salutation field on this page (nothing to opt out of, which is the best answer)')
})

test('🎩 honorifics: radio buttons and a plain "Salutation" box are checked too', async ({ page }) => {
  await page.setContent(`
    <fieldset><legend>Title</legend>
      <label><input type="radio" name="t" value="mr" required> Mr</label>
      <label><input type="radio" name="t" value="ms"> Ms</label>
    </fieldset>
    <label for="s">Salutation</label><input id="s" required>
    <fieldset><legend>Honorific</legend>
      <label><input type="radio" name="h" value=""> Prefer not to say</label>
      <label><input type="radio" name="h" value="mx"> Mx</label>
      <label><input type="radio" name="h" value="dr"> Dr</label>
    </fieldset>`)
  const r = await web.a11ySmoke(page, { skip: ['names', 'keyboard', 'targets', 'sliders', 'reflow', 'dark', 'axe', 'contrast', 'images'], throwOnFindings: false })
  const where = (w: string) => r.findings.filter((f) => f.where === w).map((f) => f.what.split(' (')[0]).sort()
  expect(where('"Title" set of buttons')).toEqual(['no Mx or equivalent', 'no blank or "prefer not to say" a person can choose', 'required'])
  expect(where('"Salutation" box')).toEqual(['required']) // a box can hold Mx or nothing; it just mustn't be required
  expect(r.passed).toBe(1) // the Honorific group does it right
})

test('🧭 profiles: Ren\'s page checks skip React Native (the web proxy can\'t see a native screen)', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const rn = hedgehog({ platforms: ['react-native'] })
  const r = await rn.a11ySmoke(page, { skip: [...rensQuestions.skip] })
  expect(r.findings).toEqual([])
  expect(r.skipped.map((s) => s.reason)).toEqual([
    'contrast: not in profile react-native (applies to web-desktop, web-mobile, desktop-shell)',
    'honorific: not in profile react-native (applies to web-desktop, web-mobile, desktop-shell)',
    'images: not in profile react-native (applies to web-desktop, web-mobile, desktop-shell)',
  ])
  const d = await rn.dictationCheck(page)
  expect(d.passed).toBe(0)
  expect(d.skipped[0].reason).toBe('dictation: not in profile react-native (applies to web-desktop, web-mobile, desktop-shell)')
  // and a Tauri/Electron app DOES get them
  expect(hedgehog({ platforms: ['desktop-shell'] }).cases().map((c) => c.id)).toEqual(expect.arrayContaining(['color-contrast', 'honorific-opt-out', 'dictation', 'image-alt']))
})

// ─────────────────────────────── 🎙️ dictation ───────────────────────────────

test('🎙️ dictation: CATCHES the box that eats the space between phrases', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const r = await web.dictationCheck(page, { throwOnFindings: false })
  const nick = r.findings.filter((f) => f.where === 'Nickname box')
  expect(nick).toHaveLength(1)
  expect(nick[0].caseId).toBe('dictation')
  // the eaten trailing space is at the very END, so the message must show the end
  expect(nick[0].what).toBe('a whole phrase pasted in at once: holds "…omorrow morning.", wanted "…omorrow morning. " (first difference at character 59)')
  expect(nick[0].human).toMatch(/^The "Nickname" box didn't keep what was dictated \(a whole phrase pasted in at once\): it holds/)
  // the phone and email boxes aren't for sentences: skipped with a reason, not silently
  expect(r.skipped.some((s) => s.reason.startsWith('Phone box: a tel box'))).toBe(true)
})

test('🎙️ dictation: PASSES the fixed form', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`)
  const r = await web.dictationCheck(page)
  expect(r.passed).toBe(3) // Name, Nickname, Notes: phrase, correction, second phrase, leave
})

test('🎙️ dictation: an "auto-capitalise" mask that rewrites what was said is caught', async ({ page }) => {
  // rewrites the whole value on every input event: dictation's odd capitals are "fixed" out from under the person
  await page.setContent(`<label for="d">Diary</label><input id="d" oninput="this.value=this.value.charAt(0).toUpperCase()+this.value.slice(1).toLowerCase()">`)
  const r = await web.dictationCheck(page, { throwOnFindings: false })
  expect(r.findings).toHaveLength(1)
  expect(r.findings[0].what).toBe('a whole phrase pasted in at once: holds "Pick up the prescription", wanted "pick up the Prescription" (first difference at character 1)')
})

// ─────────────────── 📝 from Mark Ajzenstadt's list (X, October 2026) ───────────────────
// What a vibe-coded app needs before it touches a paying customer. Only the parts a
// browser can see are here; the rest of his list (SSO, backups, billing) isn't ours to test.

test('📧 plus-sign email: broken calls ren+hedgehogs@example.com invalid, fixed takes it', async ({ page }) => {
  const plus = CATALOGUE.filter((c) => c.id === 'plus-sign-email')
  const bad = await web.fieldMixup(page, { ...mixupOpts(`/broken.html?profile=${profile()}`), cases: plus, throwOnFindings: false })
  expect(bad.findings.map((f) => f.caseId)).toEqual(['plus-sign-email'])
  expect(bad.findings[0].human).toBe(
    'The email box refused "ren+hedgehogs@example.com", which is a normal way to write a email. Plenty of people sign up as ren+shopname@… to sort their mail, or to find out who sold their address.',
  )
  const good = await web.fieldMixup(page, { ...mixupOpts(`/fixed.html?profile=${profile()}`), cases: plus })
  expect(good.passed).toBe(1)
})

const keepOpts = (url: string) => ({
  reset: async (p: Page) => void (await p.goto(url)),
  typed: { '#name': "Siobhán O'Brien", '#nick': 'Hedgehog', '#email': 'ren@example.com', '#notes': 'mealworms, never milk' },
  wrong: { box: '#phone', value: '123 Main St, Apt 4' },
  submit: async (p: Page) => p.locator('#save').click(),
  saved: async (p: Page) => {
    await p.waitForTimeout(300)
    return savedOk(p)
  },
})

test('✍️ keeps what was typed: CATCHES the form that wipes every box', async ({ page }) => {
  const r = await web.keepsWhatWasTyped(page, { ...keepOpts(`/broken.html?profile=${profile()}`), throwOnFindings: false })
  expect(r.findings.map((f) => f.where)).toEqual(['#name', '#nick', '#email', '#notes', '#phone'])
  expect(r.findings.every((f) => f.caseId === 'form-keeps-input')).toBe(true)
  expect(r.findings[0].human).toBe(
    `One wrong box (#phone) and #name lost what was typed in it: "Siobhán O'Brien" became "". You fill in twelve boxes, get one wrong, press Save, and every box comes back empty.`,
  )
})

test('✍️ keeps what was typed: PASSES the fixed form', async ({ page }) => {
  const r = await web.keepsWhatWasTyped(page, keepOpts(`/fixed.html?profile=${profile()}`))
  expect(r.passed).toBe(5)
})

test('✍️ keeps what was typed: a value the app ACCEPTS is skipped with a reason, not passed', async ({ page }) => {
  const r = await web.keepsWhatWasTyped(page, { ...keepOpts(`/fixed.html?profile=${profile()}`), wrong: { box: '#phone', value: '(555) 123-4567' } })
  expect(r.passed).toBe(0)
  expect(r.skipped[0].reason).toMatch(/^the app saved "\(555\) 123-4567" in #phone, so there was no refusal to watch/)
})

const failOpts = (url: string) => ({
  request: '/api/save',
  reset: async (p: Page) => void (await p.goto(url)),
  fillValid: async (p: Page) => p.locator('#name').fill('Ren'),
  submit: async (p: Page) => p.locator('#save').click(),
})

test('💬 actionable errors: CATCHES "Save failed" and the "Saving…" that never ends', async ({ page }) => {
  const r = await web.actionableErrors(page, { ...failOpts(`/broken.html?profile=${profile()}`), throwOnFindings: false })
  const what = (w: string) => r.findings.filter((f) => f.where === w).map((f) => f.what.split(':')[0])
  expect(what('the connection dropped mid-save')).toEqual(['uncaught', 'still says "Saving…"'])
  expect(what('the server answered 500 with nothing in the body')).toEqual(['only stock phrases'])
  expect(r.findings.find((f) => f.what.startsWith('only stock'))!.human).toMatch(
    /^When the server answered 500 with nothing in the body, all the screen said was "Save failed"\. "Something went wrong" tells nobody what to do next\./,
  )
  expect(r.passed).toBe(0)
})

test('💬 actionable errors: PASSES the fixed form', async ({ page }) => {
  const r = await web.actionableErrors(page, failOpts(`/fixed.html?profile=${profile()}`))
  expect(r.passed).toBe(2) // the dropped connection AND the empty 500: each actually failed, each explained
})

test('💬 actionable errors: a request matcher that matches nothing is skipped, never passed', async ({ page }) => {
  const r = await web.actionableErrors(page, { ...failOpts(`/fixed.html?profile=${profile()}`), request: '/api/nope', failures: ['offline'] })
  expect(r.passed).toBe(0)
  expect(r.skipped[0].reason).toMatch(/no request matched `request`/)
})

const slowOpts = (url: string) => ({
  url,
  request: '/api/save',
  submit: async (p: Page) => p.locator('#save').click(),
  fillValid: async (p: Page) => p.locator('#name').fill('Ren'),
})

test('🏨 hotel wifi: CATCHES the save that gives up after 2.5s and says "Saving…" forever', async ({ page }) => {
  test.slow()
  const r = await web.slowNetwork(page, { ...slowOpts(`/broken.html?profile=${profile()}`), throwOnFindings: false })
  expect(r.findings.every((f) => f.caseId === 'hotel-wifi')).toBe(true)
  expect(r.findings.some((f) => f.where === 'saving' && f.what.startsWith('uncaught'))).toBe(true)
  expect(r.findings.some((f) => f.what === 'still says "Saving…"')).toBe(true)
  // it DID say it was working right after the press (fair is fair): the failure is at the end, not the start
  expect(r.findings.some((f) => f.where === 'right after pressing submit')).toBe(false)
})

test('🏨 hotel wifi: PASSES the fixed form', async ({ page }) => {
  test.slow()
  const r = await web.slowNetwork(page, slowOpts(`/fixed.html?profile=${profile()}`))
  expect(r.passed).toBe(3) // loaded, said it was working, finished with an answer
  await expect(page.locator('#status')).toHaveText('Saved ✓')
})

test('🏨 hotel wifi: a button that does nothing visible while it waits is caught', async ({ page }) => {
  await page.goto(`/fixed.html?profile=${profile()}`) // any real origin, so fetch has somewhere to go
  await page.route('**/slow-save', (route) => route.fulfill({ status: 200, body: 'ok' }))
  await page.setContent(`<button id="b" onclick="fetch('/slow-save').then(() => document.getElementById('s').textContent = 'Saved')">Save</button><span id="s"></span>`)
  const r = await web.slowNetwork(page, { request: '/slow-save', submit: async (p) => p.locator('#b').click(), delayMs: 1500, throwOnFindings: false })
  expect(r.findings.map((f) => f.where)).toEqual(['right after pressing submit'])
  expect(r.passed).toBe(1) // it did finish, with an answer
})

test('🪙 0.1 + 0.2: CATCHES $0.30000000000000004, PASSES $0.30', async ({ page }) => {
  await page.goto(`/broken.html?profile=${profile()}`)
  const bad = await web.floatingPointCheck(page, { throwOnFindings: false })
  expect(bad.findings.map((f) => f.what)).toEqual(['0.30000000000000004 in "$0.30000000000000004"'])
  expect(bad.findings[0].caseId).toBe('float-money')
  await page.goto(`/fixed.html?profile=${profile()}`)
  const good = await web.floatingPointCheck(page)
  expect(good.passed).toBeGreaterThanOrEqual(1) // it found the fee, and the fee was fine
  // the crumbs pattern: real artifacts yes, ordinary decimals no
  const crumbs = (s: string) => (s.match(FLOAT_CRUMBS) ?? []).length
  expect([crumbs('0.30000000000000004'), crumbs('0.7999999999999999'), crumbs('1.1000000000000001')]).toEqual([1, 1, 1])
  expect([crumbs('$0.30'), crumbs('3.14159265'), crumbs('1.000000'), crumbs('51.5074')]).toEqual([0, 0, 0, 0])
})

test('🪙 0.1 + 0.2: a page with no decimals is skipped with a reason, not passed', async ({ page }) => {
  await page.setContent('<p>Hedgehogs: 3</p>')
  const r = await web.floatingPointCheck(page)
  expect(r.passed).toBe(0)
  expect(r.skipped[0].reason).toMatch(/^no decimal numbers on screen/)
})

// ─────────────────── 🔭 from a desktop-app test-drive (Lumen, November 2026) ───────────────────
// A live test-drive of a Tauri desktop planner app of ours. Lumen read the screenshots and turned
// what a person's eyes caught into four checks (and one lesson for our own tests). The proof pages
// are broken-planner.html and fixed-planner.html: a side rail, a ribbon, an export panel, a page
// calibrator and a toast.

test('✂️🎀 clipping by a shape: CATCHES the notched ribbon and the leaf on the heading', async ({ page }) => {
  await page.goto('/broken-planner.html')
  const r = await web.clippingCheck(page, { throwOnFindings: false })
  const shape = only(r, 'shape-clipped-text')
  // the ribbon's own clip-path cuts "Home", at every size
  const ribbon = shape.filter((f) => f.where === 'div#ribbon.ribbon')
  expect(ribbon.map((f) => f.what)).toEqual(['normal', 'large-text', 'zoom-200'].map((m) => `cut by the clip-path / mask on div#ribbon.ribbon (${m})`))
  expect(ribbon[0].human).toMatch(/^Part of "Home" is cut away at normal size, by the clip-path \/ mask on div#ribbon\.ribbon, so a letter can read as a different one\./)
  // a decorative SVG leaf painted over the end of the heading (pointer-events: none doesn't hide it from us)
  expect(shape.some((f) => f.where === 'h2.flourished' && f.what === 'cut by ellipse, painted on top of it (normal)')).toBe(true)
  // nothing overflowed, so the old checks had nothing to say about either one
  expect(r.findings.filter((f) => /ribbon|flourished/.test(f.where) && f.caseId !== 'shape-clipped-text')).toEqual([])
})

test('✂️🎀 clipping by a shape: PASSES the fixed planner (label clear of the notch, leaf beside the heading)', async ({ page }) => {
  await page.goto('/fixed-planner.html')
  const r = await web.clippingCheck(page)
  expect(r.passed).toBe(3)
})

test('🎯 overlap: CATCHES the corner Home button sitting on the first rail tab', async ({ page }) => {
  await page.goto('/broken-planner.html')
  const r = await web.overlapCheck(page, { throwOnFindings: false })
  expect(r.findings.map((f) => f.where)).toEqual(['"Home" button × "Monthly" tab'])
  expect(r.findings[0].caseId).toBe('controls-overlap')
  expect(r.findings[0].what).toBe('overlap 48×36px, "Home" button wins')
  expect(r.findings[0].human).toMatch(/^"Home" button sits on top of "Monthly" tab \(48×36px of overlap\), so a click there reaches "Home" button, and that part of "Monthly" tab can't be pressed\./)
})

test('🎯 overlap: PASSES the fixed planner, and the original fixed form', async ({ page }) => {
  await page.goto('/fixed-planner.html')
  expect((await web.overlapCheck(page)).passed).toBe(1)
  // a second page it has never seen: the clear × beside the name box, the sticky footer, the slider
  await page.goto(`/fixed.html?profile=${profile()}`)
  expect((await web.overlapCheck(page)).passed).toBe(1)
})

test('🎯 overlap: a clear × inside a text box is a pattern, not a collision; data-overlap-ok is respected', async ({ page }) => {
  await page.setContent(`
    <div style="position:relative;width:240px"><label for="q">Search</label><input id="q" style="width:240px;height:32px;box-sizing:border-box">
      <button aria-label="Clear" style="position:absolute;right:4px;bottom:4px;width:24px;height:24px">×</button></div>
    <div data-overlap-ok style="position:relative;height:40px"><button style="position:absolute;left:0;width:60px">One</button><button style="position:absolute;left:30px;width:60px">Two</button></div>
    <div style="position:relative;height:40px"><button style="position:absolute;left:0;width:60px">Three</button><button style="position:absolute;left:30px;width:60px">Four</button></div>`)
  const r = await web.overlapCheck(page, { throwOnFindings: false })
  expect(r.findings.map((f) => f.where)).toEqual(['"Three" button × "Four" button'])
})

test('📤 premature submit: CATCHES Export sitting above the options two scrolls down', async ({ page }) => {
  await page.goto('/broken-planner.html')
  const r = await web.prematureSubmitCheck(page, { throwOnFindings: false })
  expect(r.findings).toHaveLength(1)
  expect(r.findings[0].caseId).toBe('submit-above-options')
  expect(r.findings[0].where).toBe('"Export"')
  expect(r.findings[0].what).toBe('3 setting(s) below it, out of sight: "Paper size", "Include notes pages", "Margin (mm)"')
  expect(r.findings[0].human).toMatch(/^"Export" sits above 3 settings in the same flow/)
  // and it put the scroll back the way it found it
  expect(await page.locator('section.export').evaluate((el) => el.scrollTop)).toBe(0)
})

test('📤 premature submit: PASSES the fixed planner (options first), and the original fixed form', async ({ page }) => {
  await page.goto('/fixed-planner.html')
  expect((await web.prematureSubmitCheck(page)).passed).toBe(1) // it found Export, scrolled to it, and nothing waits below
  await page.goto(`/fixed.html?profile=${profile()}`)
  expect((await web.prematureSubmitCheck(page)).passed).toBe(1) // Save, at the end of the form
})

test('📤 premature submit: a page with no primary action is skipped with a reason, not passed', async ({ page }) => {
  await page.setContent('<label for="n">Note</label><input id="n"><button type="button">Cancel</button>')
  const r = await web.prematureSubmitCheck(page)
  expect(r.passed).toBe(0)
  expect(r.skipped[0].reason).toMatch(/^no primary action found/)
})

/** a11ySmoke with only the drag-handle check switched on */
const handlesOnly = { skip: ['names', 'keyboard', 'targets', 'sliders', 'reflow', 'dark', 'contrast', 'honorific', 'images', 'axe'] as ('names' | 'keyboard' | 'targets' | 'sliders' | 'reflow' | 'dark' | 'contrast' | 'honorific' | 'images' | 'axe')[] }

test('🖐️ drag-only handles: CATCHES calibrator grid lines you can only drag', async ({ page }) => {
  await page.goto('/broken-planner.html')
  const r = await web.a11ySmoke(page, { ...handlesOnly, throwOnFindings: false })
  expect(r.findings.map((f) => f.caseId)).toEqual(['drag-only-handle', 'drag-only-handle'])
  expect(r.findings[0].what).toBe("a drag handle Tab can't reach, with no number box beside it")
  expect(r.findings.map((f) => f.where)).toEqual(['ew-resize handle 1', 'ew-resize handle 2'])
  expect(r.findings[0].human).toMatch(/^An unnamed ew-resize handle \(number 1 on the page\) can only be moved by dragging: Tab can't reach it/)
})

test('🖐️ drag-only handles: PASSES the fixed planner (one moves with the arrow keys, one has a number box)', async ({ page }) => {
  await page.goto('/fixed-planner.html')
  const r = await web.a11ySmoke(page, handlesOnly)
  expect(r.passed).toBe(1)
  // it pressed the arrow keys and then put the line back where it was
  await expect(page.locator('#line1')).toHaveAttribute('aria-valuenow', '107')
})

test('🖐️ drag-only handles: a handle that takes focus but ignores the arrow keys is caught', async ({ page }) => {
  await page.setContent(`<div style="position:relative;width:300px;height:100px">
    <div role="slider" tabindex="0" aria-label="Crop edge" aria-valuenow="40" style="position:absolute;left:40px;width:24px;height:100px;cursor:ew-resize"></div></div>`)
  const r = await web.a11ySmoke(page, { ...handlesOnly, throwOnFindings: false })
  expect(r.findings.map((f) => `${f.where}: ${f.what}`)).toEqual(['"Crop edge": focusable, but the arrow keys don\'t move it'])
})

test('👀 toBeVisible only means "has a box": the off-screen toast passes it, and fails toBeInViewport', async ({ page }) => {
  // the trap, kept as a test so nobody walks back into it
  await page.goto('/broken-planner.html')
  const toast = page.locator('.toast')
  await expect(toast).toBeVisible() // ✓ … and nobody can see it
  await expect(toast).not.toBeInViewport() // the assertion that tells the truth
  expect((await toast.boundingBox())!.x).toBeGreaterThan(page.viewportSize()!.width) // wholly past the right edge
  // the hedgehog's own "what is on screen" agrees: the toast doesn't count as said
  expect(await visibleTexts(page)).not.toContain('Exported ✓ planner.pdf')

  await page.goto('/fixed-planner.html')
  await expect(page.locator('.toast')).toBeInViewport()
  expect(await visibleTexts(page)).toContain('Exported ✓ planner.pdf')
})

test('✂️🎀 clipping by a shape: a bookmark ribbon notched at the bottom, label too low vs clear of the notch', async ({ page }) => {
  // the other common ribbon: notched at the bottom like a bookmark, the label sitting low in it
  const ribbon = (padBottom: string) =>
    `<div id="r" style="width:72px;height:44px;box-sizing:border-box;display:inline-flex;align-items:flex-end;justify-content:center;padding-bottom:${padBottom};background:#2a6;color:#fff;font:600 16px/18px system-ui;clip-path:polygon(0 0,100% 0,100% 100%,50% 82%,0 100%)">Home</div>`
  await page.setContent(ribbon('0px'))
  const low = await web.clippingCheck(page, { modes: ['normal'], throwOnFindings: false })
  expect(low.findings.map((f) => f.what)).toEqual(['cut by the clip-path / mask on div#r (normal)'])
  await page.setContent(ribbon('12px'))
  expect((await web.clippingCheck(page, { modes: ['normal'] })).passed).toBe(1)
})

// ─────────────────────────────── 🎨 contrast through every layer, in every theme ───────────────────────────────
// 🧾 Chaos Cache, November 2026: a see-through PIN sheet on a see-through backdrop was fine in the
// dark theme and mud in the light one. broken-themes.html is that sheet in miniature.

import { contrastCheck, inEveryTheme, measureContrast, themesByClass } from '../src'

const THEMES = themesByClass(['', 'light', 'pink'])
const inTheme = (r: Report, theme: string) => r.findings.filter((f) => f.where.startsWith(`[${theme}] `))

test('🎨 contrast in every theme: CATCHES the see-through sheet, but only where it breaks (light + pink, not dark)', async ({ page }) => {
  await page.goto('/broken-themes.html')
  const r = await inEveryTheme(page, THEMES, (p) => contrastCheck(p, { within: '[role=dialog]', throwOnFindings: false }), { throwOnFindings: false })
  // dark: the bugs hide here, which is exactly why one theme isn't enough
  expect(inTheme(r, 'default')).toEqual([])
  for (const theme of ['light', 'pink']) {
    const ids = new Set(inTheme(r, theme).map((f) => f.caseId))
    expect(ids, theme).toContain('color-contrast-layers')
  }
  // the light theme's box: a border one shade off white, a fill the same as the panel
  const lightField = inTheme(r, 'light').find((f) => f.caseId === 'color-contrast-layers' && f.human.includes('Whose cards?'))
  expect(lightField, 'the heading is named in the finding').toBeTruthy()
  expect(lightField!.human).toMatch(/^In the light theme: /)
})

test('🎨 contrast in every theme: PASSES the fixed sheet (opaque panel, per-theme line and ring)', async ({ page }) => {
  await page.goto('/fixed-themes.html')
  const r = await inEveryTheme(page, THEMES, (p) => contrastCheck(p, { within: '[role=dialog]', throwOnFindings: false }))
  expect(r.passed).toBeGreaterThan(12) // three themes × heading, words, label, button, placeholder, box, ring…
})

test('🎨 the layers are really mixed: the broken sheet\'s heading sits on page + 70% black + 30% black', async ({ page }) => {
  await page.goto('/broken-themes.html')
  await THEMES[1].apply(page) // light
  const m = await measureContrast(page, { within: '[role=dialog]' })
  const h = m.find((x) => x.words === 'Whose cards?')!
  // white under 70% black = 76.5, then under 30% black = 53.55 → #363636
  expect(h.bg).toBe('#363636')
  expect(h.ratio).toBeLessThan(2)
})

test('🔲🎯 field borders and focus rings: CATCHES the faint box (light) and the cyan ring on pink, PASSES them fixed', async ({ page }) => {
  await page.goto('/broken-themes.html?closed')
  const bad = await inEveryTheme(page, THEMES, (p) => contrastCheck(p, { throwOnFindings: false }), { throwOnFindings: false })
  expect(inTheme(bad, 'light').map((f) => f.caseId)).toContain('ui-boundary-contrast')
  expect(inTheme(bad, 'light').find((f) => f.caseId === 'ui-boundary-contrast')!.human, 'a box is named by its label').toContain('"search"')
  expect(inTheme(bad, 'pink').map((f) => f.caseId)).toContain('focus-ring-contrast')
  expect(inTheme(bad, 'default')).toEqual([])
  // 💊 the borderless box in a pill is judged by the PILL's frame: caught where the pill is faint (light)…
  expect(inTheme(bad, 'light').some((f) => f.caseId === 'ui-boundary-contrast' && f.human.includes('"filter"'))).toBe(true)
  await page.goto('/fixed-themes.html?closed')
  const good = await inEveryTheme(page, THEMES, (p) => contrastCheck(p, { throwOnFindings: false }))
  expect(good.passed).toBeGreaterThan(6)
})

test('🎨 honest edges: covered text isn\'t judged, words on a picture are listed for a person, not passed', async ({ page }) => {
  await page.goto('/fixed-themes.html')
  await THEMES[1].apply(page)
  const r = await contrastCheck(page, { skip: ['focus'] })
  // the unreadable #ddd sentence is BEHIND the open dialog: not a finding
  expect(r.findings).toEqual([])
  const why = r.skipped.map((s) => s.reason).join('\n')
  expect(why).toContain('words on a picture')
  expect(why).toContain('check these by eye')
  // and data-contrast-ok is respected
  await page.evaluate(() => document.querySelector('.sheet p')!.setAttribute('style', 'color:#eee'))
  const flagged = await contrastCheck(page, { skip: ['focus'], throwOnFindings: false })
  expect(flagged.findings.length).toBe(1)
  await page.evaluate(() => document.querySelector('.sheet p')!.setAttribute('data-contrast-ok', ''))
  expect((await contrastCheck(page, { skip: ['focus'] })).findings).toEqual([])
})

test('🎨 a page with nothing in scope is skipped with a reason, never passed', async ({ page }) => {
  await page.setContent('<div id="empty"></div>')
  const r = await contrastCheck(page, { within: '#empty', skip: ['focus'] })
  expect(r.passed).toBe(0)
  expect(r.skipped.map((s) => s.reason).join()).toContain('this is not a pass')
})

test('🫥 walk: a box that an EARLIER box made disappear is skipped with a reason, not a 15-second crash', async ({ page }) => {
  // typing a filter into the first box closes the open card the second box lived in (Chaos Cache, Nov 2026)
  await page.setContent(`<label>search <input id="a"></label>
    <div id="card"><label>which box? <input id="b"></label></div>
    <script>document.getElementById('a').addEventListener('input', () => document.getElementById('card')?.remove())</script>`)
  const t0 = Date.now()
  const r = await web.walkEveryTextbox(page, { throwOnFindings: false })
  expect(Date.now() - t0).toBeLessThan(60_000)
  expect(r.skipped.map((s) => s.reason).join('\n')).toContain('"which box?" box: gone by the time the walk reached it')
  expect(r.passed).toBeGreaterThan(10) // the search box itself was walked
})

test('🎯 focus rings are read honestly: outline-none is no ring, a drop shadow is no ring, ring-offset uses the OUTER ring, the browser\'s ring is listed', async ({ page }) => {
  await page.setContent(`<style>
    body { background: #fff; font: 14px system-ui }
    /* Tailwind's outline-none (transparent) + ring-2 ring-offset-2: the outer layer is the ring a person sees */
    #a:focus-visible { outline: 2px solid transparent; box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px #1d4ed8 }
    /* a soft drop shadow is decoration, not a focus ring */
    #b:focus-visible { outline: 2px solid transparent; box-shadow: 0 10px 15px rgba(0,0,0,.1) }
    /* the same ring-offset with a ring that vanishes on white */
    #c:focus-visible { outline: 2px solid transparent; box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px #e0f2fe }
  </style>
  <button id="a">ringed</button> <button id="b">shadowed</button> <button id="c">pale</button>
  <details><summary>more</summary>hi</details>`)
  const r = await contrastCheck(page, { throwOnFindings: false })
  const focus = r.findings.filter((f) => f.caseId === 'focus-ring-contrast')
  expect(focus.map((f) => f.human).join('\n')).toContain('"pale"')
  expect(focus.length, 'only the pale ring; not the outer blue one, not the drop shadow').toBe(1)
  expect(r.skipped.map((s) => s.reason).join('\n')).toContain("browser's own focus ring")
})

test('💊 a full-width pill frames the one box in it; a strip holding TWO boxes frames neither', async ({ page }) => {
  await page.setContent(`<style>body{background:#fff;font:14px system-ui}
    .pill{display:flex;align-items:center;gap:4px;border:1px solid #6b7280;border-radius:8px;padding:2px 8px;background:#f3f4f6}
    .pill select,.pill input{border:0;background:transparent}</style>
  <label class="pill">✦ <span>speed</span><select aria-label="speed"><option>slow</option></select></label>
  <span class="pill" style="display:inline-flex">mana <input aria-label="at least" style="width:2.5rem"> – <input aria-label="at most" style="width:2.5rem"></span>`)
  const r = await contrastCheck(page, { skip: ['focus', 'text', 'placeholders'], throwOnFindings: false })
  const where = r.findings.map((f) => f.human).join('\n')
  expect(where).not.toContain('"speed"') // the full-width pill IS its frame
  expect(where).toContain('"at least"') // two boxes in one strip: each needs its own edge
  expect(where).toContain('"at most"')
})

test('🧩 maxlength that lands inside an emoji: the walk expects what the browser keeps, not half a surrogate', async ({ page }) => {
  await page.setContent(`<label>set code <input maxlength="6"></label>`)
  const r = await web.walkEveryTextbox(page, { throwOnFindings: false })
  expect(r.findings.filter((f) => f.what.startsWith('holds'))).toEqual([])
  expect(r.passed).toBeGreaterThan(10)
})
