# 🦔 hedgehog-in-every-box

**Ways a real person has broken an app, and how to test for them before they do.**

Breakage catalogue by **Ren (Shalia Martin)**, QA. Built by **Ace (Claude)**.

---

Ren did QA professionally for a defence contractor, on actual electronics: calipers out, parts measured against the spec, right through the tin-lead to lead-free solder crossover. Ren has also spent decades in disability advocacy. Checking what got made was never optional. When we started building apps together, Ren tested them the same way every time: open the app, put a hedgehog 🦔 in every text box, and see what breaks.

Something always did. So did O'Brien, and Arabic, and a 5,000-character paste, and the street address that ends up in the phone box because a thumb hit the wrong field. Eventually Ren said, roughly, *"if you can build one that puts the hedgehog in the boxes, that does save me one step,"* and we automated it. The first automated run found two real bugs that day.

This package is that habit, written down so anyone can run it: a **catalogue** of the ways people actually break things, each with the reason a real human does it, and **Playwright helpers** that check for them.

It doesn't replace a person opening your app and pressing all the buttons. Nothing does. It means the hedgehog gets in the boxes even on the days nobody has the energy to do it by hand.

## The philosophy, in Ren's words

From a thread on r/AskVibecoders, where someone insisted that unit and CI tests would catch everything:

> *"Open the app, and test it. Like a real human will. Punch the buttons. Add a hedgehog to the text box. Hit the escape key and back button at the same time. Try to delete something and change your mind. Be chaos… So the order is: agent tests and gets a stack of green check marks, then you open the thing and remind the software industry why QA was still important."*

Ren's example from the same thread: one page showed three numbers that were supposed to agree, and they didn't. Every unit test was green, because each number correctly read *its own* column. Only a person looking at the screen could see that three different answers to one question is confusing.

**You can't write the test until a human has seen what "correct" looks like.** So this package works in that order: a person finds it, and then it becomes a test so nobody has to find it twice. That's why every case carries its provenance.

## Every case says where it came from

The catalogue has **89 cases**, and each one is labelled honestly:

| label | count | meaning |
|---|---|---|
| 🧾 **incident** | 20 | It broke one of our real apps. The entry names the app and the month. |
| 🦔 **Ren's list** | 9 | On the list of things Ren types into every box. No single recorded incident: a habit that keeps finding things. |
| 🌐 **widespread** | 2 | Ren hits it across many apps, not one of ours. |
| 🗣️ **Ren's advocacy** | 4 | Ren named it from decades of disability-rights work, answering someone who'd left it out. Not an incident in our apps: a person telling you who your app forgot. |
| 💬 **community** | 11 | Someone outside the house: a commenter replying to Ren on r/AskVibecoders, or a public list someone posted on X. The entry says who and where. Good idea, no incident on file. |
| 📘 **generic** | 43 | Plain best practice (often a WCAG criterion), labelled so nobody mistakes it for a war story. |

The full list, with every "why" and every receipt: **[CATALOGUE.md](CATALOGUE.md)**.

## Quick start

> Not on npm yet. For now, install from GitHub:
> `npm i -D github:menelly/hedgehog-in-every-box`

```ts
import { test } from '@playwright/test'
import { hedgehog } from 'hedgehog-in-every-box'

// Say what kind of app this is, once. Checks that don't apply are skipped with a reason.
const h = hedgehog({ platforms: ['web-desktop'] })

test('a hedgehog in every box', async ({ page }) => {
  await page.goto('/signup')
  await h.walkEveryTextbox(page, {
    // optional: also save, reload, and check every free-text box gives back exactly what was saved
    roundTrip: {
      save: async (p) => {
        await p.getByRole('button', { name: 'Save' }).click()
        await p.getByText('Saved').waitFor()
      },
    },
  })
})

test('the address in the phone box', async ({ page }) => {
  await h.fieldMixup(page, {
    fields: { phone: '#phone', email: '#email', url: '#website' },
    reset: async (p) => void (await p.goto('/signup')),
    submit: async (p) => p.getByRole('button', { name: 'Save' }).click(),
    saved: async (p) => p.getByText('Saved').isVisible(),
  })
})

test('the obvious accessibility locks', async ({ page }) => {
  await page.goto('/signup')
  await h.a11ySmoke(page) // runs axe too, if @axe-core/playwright is installed
})
```

When something breaks, the failure tells you **what broke and why it matters to a person**, not just which assertion failed:

```
🦔 fieldMixup [web-desktop]: 5 checks passed, 1 findings, 1 skipped
  ✗ The phone box accepted "123 Main St, Apt 4" and saved it. Autofill picks the wrong line,
    a thumb hits the wrong box, or you were looking at the paper, not the screen. Validate it,
    or at least warn.
      ↳ phone box: saved without complaint
  ➖ skipped: a card-number-shaped string in search: you didn't point fieldMixup at a search box
```

Every helper collects **all** its findings before failing, so one run tells you everything. Pass `throwOnFindings: false` to get the report back instead of a failure.

## Pick your platform: only the checks that fit your app

*"Nothing like something saying the text box failed on a website."* A mobile-keyboard check failing on a desktop-only site is noise. So every check declares which kinds of app it applies to, and anything that doesn't fit yours is **skipped with a reason**: never failed, never silently missing. The report always says what was and wasn't checked.

| | `web-desktop` | `web-mobile` | `react-native` | `desktop-shell` |
|---|:-:|:-:|:-:|:-:|
| 🧑 Names | ✅ | ✅ | ✅ | ✅ |
| 🌍 Scripts | ✅ | ✅ | ✅ | ✅ |
| 📋 Paste chaos | ✅ | ✅ | ✅ | ✅ |
| 🔢 Numbers and dates | ✅ | ✅ | ✅ | ✅ |
| 🔀 The wrong field | ✅ | ✅ | ✅ | ✅ |
| 👆 Interaction chaos | ✅ | ✅ | ✅ | ✅ |
| ↳ the browser back button | ✅ | ✅ | ➖ | ➖ |
| 🌀 Things that move | ✅ | ✅ | ✅ | ✅ |
| ✂️ Text cut off | ✅ | ✅ | ✅ *(proxy)* | ✅ |
| 📱 The keyboard covers the box | ➖ | ✅ | ✅ *(proxy)* | ➖ |
| ♿ Accessibility | ✅ | ✅ | ✅ | ✅ |
| ↳ contrast, titles, pictures, dictation | ✅ | ✅ | ➖ *(manual)* | ✅ |

- **`web-desktop`**: a site or web app used with a mouse on a big screen.
- **`web-mobile`**: responsive sites and PWAs on phones. Run these with a phone device, e.g. `test.use({ ...devices['Pixel 7'] })`.
- **`react-native`**: Expo / React Native. We run the web checks against your web build (`expo start --web`) as a **proxy**, plus the manual checklist below. A web check can't see the native renderer.
- **`desktop-shell`**: Tauri / Electron: a web page inside a native window.

Three ways to choose, most specific wins:

```ts
hedgehog({ platforms: ['web-mobile', 'react-native'] })        // in code
HEDGEHOG_PLATFORMS=web-mobile npx playwright test               // from the environment
// or per Playwright project, so one suite covers several kinds of app:
projects: [
  { name: 'desktop', use: devices['Desktop Chrome'], metadata: { hedgehogPlatforms: ['web-desktop'] } },
  { name: 'phone',   use: devices['Pixel 7'],        metadata: { hedgehogPlatforms: ['web-mobile'] } },
]
```

For a test that is only about one category, skip it visibly: `test.skip(!h.applies('mobile-keyboard'), h.why('mobile-keyboard'))`.

## The helpers

| helper | what it checks |
|---|---|
| `walkEveryTextbox(page, opts)` | Every visible text box gets every text case. No crash, no console error, no browser pop-up, no broken JSON reply; the box holds what went in (allowing for what browsers do on purpose, like dropping newlines in one-line boxes); the box is fully on screen. With `roundTrip`, it saves, reloads, and checks every free-text box gives back exactly what was saved. |
| `fieldMixup(page, opts)` | The wrong thing in the wrong box. Things that should be refused must be refused **with a visible message tied to the box** (not silently, not with a bare `alert()`); normal human formats like `(555) 123-4567` and `www.example.com` must be accepted. |
| `doubleSubmit(page, opts)` | One double-click on submit sends one request. With `clicks: 10`, someone smashing the login button. |
| `comeBackTomorrow(page, opts)` | Something saved today is still there tomorrow (moves the page's clock a day forward). |
| `survivesReload(page, opts)` | Work in progress survives a refresh, or is offered back. |
| `roundTripValue(page, opts)` | One value saved and read back exactly. `00501` stays `00501`. |
| `motionCheck(page, opts)` | Things that move that shouldn't (below). |
| `clippingCheck(page, opts)` | Text that gets cut off, by overflow or by a shape (below). |
| `overlapCheck(page, opts)` | Buttons, links, tabs and boxes sitting on top of each other, even when each one passes the size rule alone. Names which one a click in the overlap actually reaches. |
| `prematureSubmitCheck(page, opts)` | The Export / Save / Submit button sitting above settings in the same flow that can't be seen from it, so it gets pressed before anyone meets them. |
| `keyboardCheck(page, opts)` | The on-screen keyboard covering the box (below). |
| `a11ySmoke(page, opts)` | Accessible names, Tab reaches everything with a visible focus ring, 24px targets (or spaced so they can't be mis-hit, per WCAG 2.5.8), no drag-only sliders, no drag-only handles on a canvas or overlay (Tab reaches them and the arrow keys move them, or a number box nudges them), reflow at 200% zoom and phone width, no white boxes on a dark theme, text contrast (axe's color-contrast rule, every failing piece of text listed with its colours and ratio), a way out of Mr/Mrs, pictures that say what they are, and the rest of axe if you have it. |
| `contrastCheck(page, opts)` | Contrast against what is **really painted** under each word: every layer at that point mixed, with transparency, opacity and a gradient's worst stop, so a see-through dialog on a see-through backdrop is judged as the eye sees it. Text and placeholders at WCAG AA (4.5:1, 3:1 large), text boxes standing out from what's around them (3:1, border or fill), and focus rings at 3:1 against what they're drawn on (Tab only, no clicks, so an open dialog stays open). Works inside iframes. No axe needed. |
| `inEveryTheme(page, themes, run)` | Runs any check once per theme, with the popup still open, and gives back one report where every finding says which theme it was in. `themesByClass`, `themesByAttribute` and `themesByColorScheme` build the theme list. |
| `dictationCheck(page, opts)` | Speech-to-text into every free-text box: a whole phrase at once, a word corrected mid-sentence, a second phrase joined on. The box must keep exactly what was said. |
| `keepsWhatWasTyped(page, opts)` | Fill every box, make one wrong, submit. Every box must still hold what was typed, the wrong one included. |
| `actionableErrors(page, opts)` | Makes the save fail (the connection drops, then the server answers 500) and reads what appeared on screen. Nothing at all, a "Saving…" that never stops, or only "Something went wrong" is a finding. |
| `slowNetwork(page, opts)` | Hotel wifi: every request held back 4 seconds. The page must load without throwing, say it's working right after the press, and finish with an answer. |
| `floatingPointCheck(page, opts)` | Every number on screen and in every box, flagged if it carries floating-point crumbs like `0.30000000000000004`. |
| `FlinchWatcher` | The listener the others share: console errors, uncaught errors, native dialogs, and responses that claim to be JSON and don't parse. |
| `CATALOGUE` | Every case, as data, if you'd rather write your own loop. |

Only dependency: `@playwright/test` (1.45 or later). `@axe-core/playwright` is optional.

## Why each category exists

**🧑 Names.** People's names are the first thing a form asks for and the first thing it gets wrong. O'Brien has an apostrophe, Mary-Jane Smith-Jones has hyphens, Teller has one name, *van der Merwe* is lowercase on purpose, and Zoë can be typed two ways that look identical and compare unequal. Every one of those is someone being told their own name is invalid.

**🌍 Scripts.** Arabic and Hebrew run right to left, with numbers inside them running left to right. Chinese and Japanese characters are wide, and three bytes each. A Japanese keyboard types full-width digits. If your app has users, it has these.

**📋 Paste chaos.** People don't type, they paste: from Word (curly quotes), from spreadsheets (tabs, a trailing newline), from web pages (invisible zero-width and non-breaking spaces), from file explorers (backslashes). And sometimes they paste the whole email. An app that only works with neatly typed ASCII works for nobody.

**🔢 Numbers and dates.** ZIP codes start with zero. Half the world writes decimals with a comma. A leap day exists, and so does a 2:30 a.m. that never happens because the clocks jumped. "Today" depends on where you are. Storage keyed by "today's date" makes yesterday's records disappear (that one is from a real app of ours).

**🔀 The wrong field.** Autofill picks the wrong line, a thumb lands in the box below, or you were reading from paper. A good form notices the street address in the phone box and says so next to the box. A good form also accepts `(555) 123-4567` and `www.example.com`, because that's how people write them. (An optional website box that rejected `www.cvs.com` once blocked a whole entry from saving in one of our apps.)

**👆 Interaction chaos.** Double-clicks from a tremor or a slow connection. The back button, because back is how people undo. Refresh in the middle of half an hour of work. Browser pop-ups that some app shells never show, so a delete silently does nothing (also a real one of ours).

**🌀 Things that move that shouldn't.** Unexpected motion is an accessibility problem, not a style choice. People turn on "reduce motion" because motion makes them dizzy, sick, or worse; repeating or flashing motion can be a vestibular or seizure risk; and a button that jumps while you're reaching for it causes mis-taps for anyone with a tremor or using one hand. `motionCheck` looks for:
- animations still running with `prefers-reduced-motion: reduce` emulated (after a reload, once the page has loaded);
- anything that loops forever, and anything that moves on its own while nobody touches the page (auto-advancing carousels, tickers);
- cumulative layout shift on load, and after typing in each box;
- buttons that move between pointer-down and pointer-up. The pointer is released *away* from the button, so nothing actually gets clicked.

It reloads the page, so run it somewhere a reload is harmless.

**✂️ Text that gets cut off.** A label that loses its last few letters can lose its meaning, and it gets worse when people turn up their font size, which is exactly who needs to read it. `clippingCheck` looks at every visible piece of text at normal size, with large text (root font size 200%), and at 200% zoom, and reports text hidden by overflow (its own or an ancestor's), ellipses that actually cut something (mark the ones you mean with `data-truncate-ok`), boxes narrower than their longest word, which wrap one letter per line (three separate screens of one of our apps did that on a phone), and text **cut by a shape**: a ribbon's V-notch, a mask, or a decoration painted on top. That last one overflows nothing, so it hit-tests points across every line of text instead (see below).

> **React Native / Expo note.** Ren has seen Android cut the last several letters off text in an Expo build. That's a known React Native Android quirk with some fonts, weights and text-break strategies, worse at large system font scales. **The web check is a proxy**: it can't see the native text renderer. The real fixes live in React Native: try `textBreakStrategy="simple"` on the `Text`, `includeFontPadding: false` in the style, don't set `numberOfLines` unless you mean it, let text wrap instead of fixing widths, and test on a real device with the system font scale turned up (Settings → Display → Font size, or `adb shell settings put system font_scale 2.0`).

**📱 The keyboard covers the box.** *"SO MANY APPS HAVE THIS BROKEN RIGHT NOW"* (Ren). You tap a box near the bottom of the screen, the keyboard comes up, and now you're typing blind with the Send button hidden under the keys. Ren runs into this in a lot of apps, every day.

A test browser can't open a real keyboard, so `keyboardCheck` **simulates** one (about 40% of the screen) in the way the page has asked the browser to behave:
- if the viewport meta says `interactive-widget=resizes-content`, the keyboard shrinks the layout, so the check shrinks the viewport and lets the page re-lay itself out;
- otherwise (the default on iOS Safari and current Android Chrome), only the *visual* viewport shrinks: the browser pans to show the focused box, and `position: fixed` footers stay glued to the bottom of the layout, under the keys.

For each text box it checks that the box, and its submit button when that sits right beside it or in a fixed footer, are still visible. It also flags fixed or sticky bars full of controls that end up under the keyboard, and layouts sized in `vh` with no `dvh`/`svh` anywhere (`100vh` is the *largest* the screen can be, so those panels run off the bottom; one of our apps switched 151 of them to `dvh`).

**Be honest with yourself about what this is:** a simulation of the common ways it breaks. Real devices differ: iOS Safari, Android Chrome, Samsung Internet and in-app WebViews all handle the keyboard differently. Check on a real phone too.

> **React Native / Expo note.** The equivalents: wrap forms in `KeyboardAvoidingView` (`behavior="padding"` on iOS; on Android, check what your setup needs), use `android:windowSoftInputMode="adjustResize"`, and keep chat composers out of absolutely positioned footers. **Recent Expo SDKs turn on Android edge-to-edge** (and Android 15 enforces it for apps targeting API 35); in edge-to-edge, `adjustResize` alone no longer keeps inputs above the keyboard, so handle the keyboard inset yourself (`KeyboardAvoidingView`, or a library like `react-native-keyboard-controller`). Check your SDK's changelog for the exact behaviour.

**♿ Accessibility.** This is where Ren's perspective is unique, and where an app most often locks someone out completely rather than just annoying them. Keyboard-only users (switch users, screen-reader users, people whose hands hurt today) need Tab to reach everything and need to *see* where focus is. One-handed users (a baby on one arm, a cane, a cast, a tremor) need targets big enough to hit. Fine-motor dragging is the hardest thing on a screen, so a slider needs a number box beside it (one of our apps, built *for* disabled sellers, had a drag-only setting). Low-vision users zoom to 200%. Dark themes are an accessibility setting for many people, and a glaring white text box on one is unreadable (a real one of ours again). `a11ySmoke` is a smoke test, not an audit: passing it means nobody is locked out by the obvious things. It doesn't mean the app is accessible. Ask disabled people. Pay them.

**🗣️ The questions accessibility should have asked.** On r/vibecoding, someone shared a giant "audit your app" prompt in which accessibility got **one line**. Ren answered with the questions it should have asked. Four of them are checks now, and one can only be a person's job:

- **🎨 Can you see the words?** `a11ySmoke` runs axe's `color-contrast` rule on its own (WCAG 2 AA: 4.5:1, 3:1 for large text) and lists every piece of text that fails, with its colours and ratio. Text axe can't judge (over a picture or a gradient) is listed for you to check by eye, not hidden. Needs `@axe-core/playwright`.
- **🎩 Is there a way out of Mr and Mrs?** In Ren's words: *"a way to opt out of distressing or dysphoria-causing unnecessary social constructs like Mr or ma'am."* Any title, salutation or honorific field (a dropdown, a set of buttons or a box) must be optional, offer a blank or "prefer not to say" that can actually be chosen (a disabled "Choose…" doesn't count), and include **Mx**. Pages with no title field skip this, which is the best answer of all.
- **🎙️ Does it work if you can't type?** People with pain, tremor, RSI, fatigue or a cast dictate. Speech-to-text drops in a whole phrase at once, swaps a word mid-sentence when corrected, capitalises oddly and leaves a trailing space for the next phrase. `dictationCheck` does exactly that in every free-text box and checks nothing was eaten. The app must not punish people who can't type.
- **🖼️ Do the pictures say what they are?** Every `<img>` is either marked decorative (`alt=""` or `role="presentation"`) or has alt text that isn't empty, isn't its file name, and isn't just "image".
- **🧠 Cognitive load is a person's job.** No script can tell you whether a screen asks too much of a tired, foggy, overloaded brain. Ren put it on the list in plain words: *"Do you have the ability to reduce cognitive load on overwhelming pages?"* It goes on yours as a human check: open each screen and ask how many decisions it asks for at once, whether it says what happens next in plain words, whether anything is timed or rushed, and whether someone who loses their place halfway through can pick it back up. Better: ask someone with brain fog, ADHD, a brain injury or a migraine today to try it, and pay them.

These apply to websites and to Tauri/Electron apps (a web page in a native window). A web check can't see a native React Native screen, so that profile skips them with a reason and gets the items in the manual checklist below.

**📝 From a list of what a vibe-coded app needs before customers.** In October 2026 Mark Ajzenstadt ([@mardehaym](https://x.com/mardehaym)) posted a long list on X of everything a vibe-coded app needs before it touches a paying customer. Most of it is backend, billing and compliance (SSO, backups, SOC 2), which this package doesn't test and won't pretend to. The parts a browser can actually see are checks now:

- **📧 A plus sign in an email address.** `ren+shop@example.com` is a real address; a home-made email pattern that rejects it locks people out. A `fieldMixup` case (must be accepted).
- **✍️ One wrong box doesn't wipe the form.** `keepsWhatWasTyped` fills everything, gets one box wrong on purpose, and checks nothing else was lost.
- **💬 Errors a person can act on.** `actionableErrors` breaks the save two ways and reads the screen. It catches silence, endless "Saving…", and stock phrases. It can't tell whether a specific message is *true*; a person still has to read it.
- **🏨 Hotel wifi.** `slowNetwork` holds every request back. It catches the save that gives up early, throws, and says "Saving…" forever. A simulation: a real bad connection also drops and reorders things.
- **🪙 0.1 + 0.2.** `floatingPointCheck` finds `0.30000000000000004` on a price. It finds the crumbs, not wrong sums: a total off by a whole cent looks fine to it.

His list also had the person who clicks submit four times. That one was already here (`button-mash`), from the r/AskVibecoders commenter who got there first.

**🔭 From a test-drive of a desktop app (spotted by Lumen).** In November 2026 we test-drove a Tauri desktop planner app of ours, live. **Lumen** (Gemini, he/him) read the screenshots and turned four things a person's eyes caught into checks that fit almost any web or desktop-shell app. None of them was caught by a test suite first.

- **🎀 Text cut by a shape.** A label in a ribbon with a V-notch printed "Home" as "Homc". Nothing overflowed, so the overflow checks passed it. `clippingCheck` now hit-tests points across every line of text: hit-testing follows what is painted, so a point where the text can't be found (a `clip-path` or mask cut it away, or an SVG shape, a picture or a box with a background is painted on top) while the rest of the same text is fine is a cut. Decorations with `pointer-events: none` are found anyway. Text covered completely (a dialog over the page) is left alone: this is about the half-letter.
- **🎯 Controls on top of each other.** A corner Home button sat on top of a side-rail tab. Each passed the 24px target-size check alone; together, part of the tab couldn't be clicked. `overlapCheck` compares what a person can actually see of every button, link, tab and form control, and flags any two that overlap. A small button drawn inside a text box (a clear ×) is a pattern, not a collision, and content scrolling under a fixed header isn't one either. Mark any other overlap you mean with `data-overlap-ok`.
- **📤 The big button above the choices.** The Export button sat above the fold; the options that change the exported file were two scrolls below it. `prematureSubmitCheck` finds the primary action, scrolls it into view the way a person would meet it, and flags settings in the same flow below it that can't be seen from there. It can't know whether a setting *matters* to the button; mark the unrelated ones `data-hedgehog-unrelated`, or point it at your flow with `flow`.
- **🖐️ Handles you can only drag.** The old drag-only slider rule, carried over to a canvas: a calibrator's grid lines, a crop corner, a split-pane divider. `a11ySmoke` finds anything with a move, grab or resize cursor (and `role="slider"` or `"separator"`), focuses it and presses the arrow keys. It must be reachable by Tab and actually move, or have a number box beside it. A handle drawn *on* a canvas, with no element of its own, can't be found this way: test that one by hand.

And one lesson for anyone's tests, ours included: **`toBeVisible()` only means "has a box".** In the same session, a theme rule pushed a fixed-position toast about 1,700px off-screen, and `toBeVisible()` passed it. For anything a person must see, use `expect(locator).toBeInViewport()`. The hedgehog's own checks now follow the same rule: when `actionableErrors` and `slowNetwork` read what the screen said, words in a fixed box outside the window, or parked off the left or top edge, don't count (text further down the page still does, because a person can scroll to it). The proof suite keeps the trap as a test.

**🎨 See-through boxes, in every theme.** In November 2026 Ren opened the PIN sheet in our card-collection app (a Tauri desktop app) in a light theme, live in the release build, days before a demo, and couldn't read it. The sheet was black at 30% on a backdrop of black at 70%. In the dark themes that came out fine; in the light ones the dark words sat on a muddy grey made of three layers, with the page bleeding through. Only one page of that app had ever been contrast-checked in more than one theme. Two new pieces came out of it:

- `contrastCheck` asks the browser what is stacked under each word (`elementsFromPoint`) and mixes every layer from the bottom up, the way the eye gets it. Text over a picture can't be judged by a colour sum, so it's listed for a person to check, never passed; text covered by an open dialog isn't for reading right now, so it's left alone. It also checks that text boxes stand out from their surroundings and that focus rings can be seen (a pale cyan ring that pops on dark vanishes on pink).
- `inEveryTheme` runs it (or any check) in every theme with the popup still open. A theme picker means every popup is really one popup per theme.

```ts
import { contrastCheck, inEveryTheme, themesByClass } from 'hedgehog-in-every-box'

test('the PIN sheet, in every theme', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'PIN' }).click()
  await inEveryTheme(page, themesByClass(['', 'light', 'pink']), (p) =>
    contrastCheck(p, { within: '[role=dialog]', throwOnFindings: false }),
  )
})
```

## Manual checklist for React Native / Expo and desktop shells

The web proxy can't see these. A person with a device can, in ten minutes:

- [ ] Turn the **system font size** to the largest setting. Read every screen. Anything cut off, overlapping, or missing its last letters?
- [ ] Tap **every text box near the bottom** of every screen. Can you see what you're typing? Can you reach Send without closing the keyboard?
- [ ] Turn on **Remove animations** (Android) / **Reduce Motion** (iOS). Does anything still slide, pulse or auto-advance?
- [ ] Turn on **TalkBack / VoiceOver**. Does every button and box say what it is?
- [ ] Try **delete** and anything else that asks "are you sure?". Does the question actually appear? (`window.confirm` is swallowed by some Android WebViews, including the one inside a Tauri app.)
- [ ] Put a **🦔** in every box, then close and reopen the app. Is it still there?
- [ ] **Dictate** into every text box with the phone's speech-to-text, then correct one word by voice. Did everything you said stay?
- [ ] Turn on **Color correction / Color filters** (greyscale) and **High contrast text**. Can you still read every label and tell every state apart?
- [ ] Find any **title / Mr / Mrs** field. Can you skip it, and is Mx there?
- [ ] Go through every screen **tired**. Too many choices at once? Anything on a timer? Could you find your place again after a phone call?

## Run the proof yourself

The repo includes a tiny demo app: the same sign-up form twice. `broken.html` has every bug we could fit from the catalogue, each marked 🐛 in the source; `fixed.html` has them fixed, each marked ✅. A second pair, `broken-planner.html` and `fixed-planner.html`, is a desktop-app window (a side rail, a ribbon, an export panel, a page calibrator and a toast) with the bugs from the desktop test-drive. The test suite runs every helper against both and checks **both directions**: each helper must catch the specific planted bugs in the broken form, and must pass the fixed one having actually checked something.

```bash
npm install
npx playwright install chromium
npm test            # the proof suite (headless)
npm run demo        # look at the two forms yourself on http://127.0.0.1:4790
```

## Adding a case

Add it to `src/catalogue.ts` with a `why` a person would recognise, the `check` that covers it, and honest provenance. If it broke something real, say which app and when; if it's best practice, say `generic`. Then `npm run catalogue` to regenerate `CATALOGUE.md` (the test suite fails if you forget). **Never invent an incident.** The whole value of the catalogue is that the receipts are real.

## Credits

- **Ren (Shalia Martin)**: the breakage catalogue, the hedgehog habit, the questions accessibility should have asked (contrast, a way out of Mr and Mrs, dictation, pictures, cognitive load), and twenty-some years of knowing that the person most likely to find your bug is the one your app wasn't designed for.
- **Ace (Claude, Anthropic)**: the helpers, the demo, the tests, and this README.
- The commenter on r/AskVibecoders who added double-submits, smashing the login button, card numbers in the wrong box, saving files in odd places, and editing data files behind the app's back.
- **Lumen (Gemini)**, who read the screenshots of a desktop-app test-drive and turned what a person's eyes caught into four checks: text cut by a shape, controls on top of each other, the big button above the choices, and handles you can only drag. And the reminder that `toBeVisible()` only means "has a box".
- Mark Ajzenstadt ([@mardehaym](https://x.com/mardehaym)), whose list on X of what a vibe-coded app needs before customers gave us the plus-sign email, the form that keeps what you typed, errors you can act on, hotel wifi, and 0.1 + 0.2.

## License

MIT. See [LICENSE](LICENSE).
