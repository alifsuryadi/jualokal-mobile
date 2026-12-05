---
name: Jualokal Mobile
description: A private, hyperlocal marketplace where every item hangs from a neighbour's lapak, never from a map point.
colors:
  canvas: "#f4fbef"
  canvas-dark: "#121d16"
  surface: "#fbfef8"
  surface-dark: "#19281f"
  shell: "#173c2b"
  shell-dark: "#1d3326"
  on-shell: "#f4fbef"
  on-shell-dark: "#e8f2e1"
  lime: "#ccfb5e"
  on-lime: "#173c2b"
  lime-soft: "#e4f9b0"
  lime-soft-dark: "#2a3d1a"
  lime-line: "#b6e34a"
  lime-line-dark: "#4f6b22"
  bed: "#f7f1e5"
  bed-dark: "#22291f"
  bed-alt: "#ece6d6"
  bed-alt-dark: "#1b2a20"
  photo: "#f7f1e5"
  photo-dark: "#e4dccb"
  photo-alt: "#ece6d6"
  photo-alt-dark: "#d8d0bd"
  ink: "#17251e"
  ink-dark: "#dbe6d5"
  muted: "#42554b"
  muted-dark: "#a3b5a8"
  line: "rgba(23,60,43,.16)"
  line-dark: "rgba(204,251,94,.14)"
  line-strong: "rgba(23,60,43,.3)"
  line-strong-dark: "rgba(204,251,94,.28)"
  sketch-ink: "#31130d"
  focus: "#173c2b"
  focus-dark: "#ccfb5e"
  warn-ink: "#7a3f0c"
  warn-ink-dark: "#f2c48a"
  warn-bg: "#fbecd6"
  warn-bg-dark: "#3a2a16"
  warn-line: "#efc993"
  warn-line-dark: "#6b4a1e"
  ok-ink: "#1f5a3a"
  ok-ink-dark: "#a9e3b6"
  ok-bg: "#dcefdc"
  ok-bg-dark: "#183524"
  map-land: "#e6f0df"
  map-land-dark: "#17271d"
  map-road: "#ffffff"
  map-road-dark: "#2a3d31"
  map-park: "#cfe6cf"
  map-park-dark: "#1d3426"
  map-area: "rgba(23,60,43,.10)"
  map-area-dark: "rgba(204,251,94,.12)"
  you: "#2f6fe0"
  you-dark: "#6ea2ff"
  primary: "#173c2b"
  primary-dark: "#b4da5a"
  on-primary: "#f4fbef"
  on-primary-dark: "#173c2b"
  selected: "#173c2b"
  selected-dark: "#2b4220"
  on-selected: "#f4fbef"
  on-selected-dark: "#ccfb5e"
  selected-line: "#173c2b"
  selected-line-dark: "#6e9436"
typography:
  display:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.005em"
  headline:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.08
  headline-person:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.05
  title:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.1
  title-section:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "23px"
    fontWeight: 600
    lineHeight: 1.15
  title-seller:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.1
  nav-title:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.3
  button:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.2
  button-android:
    fontFamily: "Roboto, Roboto Flex, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.2
  body:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.4
  label-chip:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.2
  caption:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  micro:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
  tab-label:
    fontFamily: "-apple-system, SF Pro Text, Roboto, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.2
  mono-meter:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  mono-countdown:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  mono-price:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontWeight: 600
    fontFeature: "tnum"
  mono-tag-large:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1
  mono-tag:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1
rounded:
  bubble-tail: "6px"
  band: "8px"
  cell: "10px"
  thumb: "12px"
  bed: "16px"
  card: "18px"
  panel: "22px"
  pill: "999px"
spacing:
  hair: "4px"
  tight: "8px"
  snug: "12px"
  gutter: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "54px"
    padding: "0 18px"
  button-primary-dark:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.on-lime}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "54px"
  button-primary-waiting:
    backgroundColor: "{colors.bed}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    height: "54px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "54px"
    padding: "0 18px"
  text-button-warn:
    backgroundColor: "transparent"
    textColor: "{colors.warn-ink}"
    typography: "{typography.label-chip}"
    height: "44px"
  fab-add-item:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.on-lime}"
    rounded: "18px"
    height: "56px"
    padding: "0 20px 0 16px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.label-chip}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 16px"
  chip-selected:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    rounded: "{rounded.pill}"
    height: "44px"
  chip-selected-dark:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.on-lime}"
    rounded: "{rounded.pill}"
    height: "44px"
  chip-android:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.cell}"
    height: "40px"
  chip-quick-reply:
    backgroundColor: "{colors.lime-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "44px"
  band-chip:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.on-lime}"
    typography: "{typography.mono-tag}"
    rounded: "{rounded.band}"
    padding: "7px 9px"
  price-tag:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.mono-tag}"
    height: "28px"
    padding: "0 11px 0 20px"
  price-tag-large:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.mono-tag-large}"
    height: "38px"
    padding: "0 16px 0 26px"
  photo-bed:
    backgroundColor: "{colors.photo}"
    rounded: "{rounded.bed}"
    size: "132px"
  photo-bed-alt:
    backgroundColor: "{colors.photo-alt}"
    rounded: "{rounded.bed}"
  ticket:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "16px"
  hold-banner:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    typography: "{typography.mono-countdown}"
    rounded: "20px"
    padding: "16px"
  slot-meter:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    typography: "{typography.mono-meter}"
    rounded: "{rounded.panel}"
    padding: "16px"
  slot-cell-filled:
    backgroundColor: "{colors.lime}"
    rounded: "{rounded.cell}"
    height: "40px"
  map-frame:
    backgroundColor: "{colors.map-land}"
    rounded: "{rounded.panel}"
    height: "236px"
  area-marker:
    backgroundColor: "{colors.map-area}"
    rounded: "{rounded.pill}"
    size: "96px"
  seller-marker:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.lime}"
    rounded: "{rounded.pill}"
    height: "46px"
    padding: "0 8px"
  seller-marker-count:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.on-lime}"
    typography: "{typography.mono-tag}"
    rounded: "{rounded.pill}"
    height: "22px"
  location-pill:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "0 12px"
  map-legend:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.micro}"
    rounded: "{rounded.pill}"
    height: "32px"
    padding: "0 10px"
  avatar:
    backgroundColor: "{colors.bed}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "48px"
  card-seller:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "14px"
  grade-pill:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok-ink}"
    rounded: "{rounded.pill}"
    height: "32px"
    padding: "0 12px"
  status-pill-live:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok-ink}"
    rounded: "{rounded.pill}"
    height: "26px"
    padding: "0 10px"
  status-pill-held:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.warn-ink}"
    rounded: "{rounded.pill}"
    height: "26px"
    padding: "0 10px"
  status-pill-done:
    backgroundColor: "{colors.bed}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    height: "26px"
    padding: "0 10px"
  notice-changed:
    backgroundColor: "{colors.lime-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "14px"
    padding: "11px 12px"
  notice-held:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.warn-ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.bed}"
    padding: "11px 13px"
  notice-info:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "14px"
    padding: "11px 12px"
  bubble-me:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    typography: "{typography.body}"
    rounded: "18px"
    padding: "10px 14px"
  bubble-them:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "18px"
    padding: "10px 14px"
  tab-bar-ios:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    typography: "{typography.tab-label}"
    height: "84px"
  tab-bar-android:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    height: "88px"
  tab-indicator-android:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.photo}"
    rounded: "16px"
    width: "64px"
    height: "32px"
---

# Design System: Jualokal Mobile

## Overview

**Creative North Star: "Lapak Tetangga"**

The app is a street of neighbours' stalls seen from a phone. Every item belongs to a named, nearby, accountable person: Beranda is a row of lapak (avatar, public name, handover counts, distance band, a rail of items), never an anonymous two-column product grid. The world is the Pond family of the web landing carried into native: a mint canvas, forest shell surfaces for anything that holds money or time, lime for what is live or near, cream photo beds that stay cream in dark mode, and espresso sketch ink. EB Garamond gives screens and people a voice; JetBrains Mono makes money, time, bands and slots read as exact figures; everything else is the platform face (SF Pro on iOS, Roboto on Android) so the app behaves like a good citizen of each OS.

Density is calm and one-handed: 16px gutters, 44px minimum targets, large body type (16px) for an older, less tech-savvy audience, and one primary action per screen pinned to the bottom bar. Depth is mostly hairlines and tonal surfaces; shadows belong only to things that float over the map or over a photo. Privacy is drawn, not just stated: sellers appear on the real street map as coarse dashed areas with a count, and the legend says so in words.

Two signatures carry the brand: the **hanging thrift price tag** (punched hole, string, mono price, a slight tilt) on every item photo, and the **segmented ticket** that holds one transaction from payment to both-side confirmation. North Star name is taken from the direction contract's form ("Lapak tetangga") and is not yet confirmed by the owner.

**Open items (honest status).** Item photos are espresso-ink sketches from the web landing until the owner supplies real photographs; the photo bed, tag and rail are designed to receive real photos unchanged. Every fee, slot count beyond the Basic 5, tier threshold and price shown in the prototype is a fictional example and must not be read as a product value. The map palette is evidenced for land, road, park, seller area and your position only; water, building and label colours are not yet designed. Dark mode was verified on every main screen in the 2026-12-01 audit. Dark ink and canvas are deliberately off the extremes (`#dbe6d5` on `#121d16`, about 13:1) so long reading does not halate.

**Key Characteristics:**
- Items always hang from a person's lapak; no anonymous product grid.
- Real street map with coarse seller areas, never seller points.
- Forest surfaces for money and time; lime for what is live or near.
- Garamond for screens and people, mono for figures, platform face for UI.
- Flat by default; shadows only on things floating over the map or a photo.
- Designed light and dark, with Android and iOS variants of the same tokens.

## Colors

A green Pond palette: cool mint ground, deep forest authority, one electric lime, warm cream beds for objects, and espresso ink for drawn things.

### Primary
- **Forest Shell** (`shell` / `shell-dark`): the colour of commitment. Primary buttons, the add-item FAB, selected chips, the checkout hold banner, the slot meter, seller initials markers on the map, "my" chat bubbles, completed step dots and the current-tier badge. When a surface holds money or a deadline, it is forest.
- **Pond Lime** (`lime`, with `on-lime` text): what is live or near. The distance band chip, the lime digits of countdowns and slot counts on forest, listing-count badges on seller markers, filled slot cells. Lime does not change between light and dark. In dark mode two softer derivatives carry the larger shapes: **Deep Lime** (`primary` dark `#b4da5a`, `on-primary` `#173c2b`) fills the one primary action per screen (primary button, add-item FAB, chat send), and **Moss Wash** (`selected` dark `#2b4220`, `on-selected` lime ink, `selected-line` `#6e9436`) marks the selected tab and selected chips. (Was pure lime fills on all of them; four or five neon blocks per screen on near-black glared and testers found dark mode tiring to look at.)
- **On-Lime Forest** (`on-lime`): the fixed text colour on every lime fill. It stays `#173c2b` in dark mode even though `shell` moves, so never alias it to `shell`.

### Secondary
- **Lime Wash** (`lime-soft`, edged with `lime-line`): the soft state of lime. The "schedule changed" notice in the ticket, quick-reply chips in chat, and the current rung of the tier ladder.

### Tertiary
- **Espresso Ink** (`sketch-ink`): illustration ink only, the same in both themes because it always sits on a cream photo bed. The sketch assets carry it baked in (recoloured offline, not filtered at runtime), and the price-tag string is drawn in it. It is never used for UI text.
- **Signal Amber** (`warn-ink`, `warn-bg`, `warn-line`): held, blocked or problem states. A chat message held for containing a phone number, the highlighted contact fragment in the composer, "being checked out" listing status, and the "Ada masalah dengan barang?" text button in the ticket's action bar.
- **Handover Green** (`ok-ink`, `ok-bg`): positive facts. Condition grade, "visible to neighbours" listing status.
- **Your Position Blue** (`you` / `you-dark`): the viewer's own location dot on the map, with a 3px white ring. The only blue in the system.

### Neutral
- **Mint Canvas** (`canvas` / `canvas-dark`): the screen ground, and the fill of the ticket's punched notches.
- **Leaf Surface** (`surface` / `surface-dark`): cards, the iOS tab bar, the action bar, chips at rest, the price tag face, map controls.
- **Cream Photo Bed** (`photo`, `photo-alt` and dark pairs): the bed behind every item photo, alternating between the two on a rail. In dark mode it stays cream, only slightly dimmed (`photo-dark`, `photo-alt-dark`), because real listing photos are never recoloured.
- **UI Bed** (`bed`, `bed-alt` and dark pairs): the warm neutral for UI, not photos. Avatars, waiting buttons, done pills, system chat lines, payment-method marks, locked tier badges. (It is no longer the Android navigation bar fill; that is `surface`.) Unlike `photo`, it goes dark in dark mode.
- **Forest Ink** (`ink`) and **Moss Muted** (`muted`): body text and secondary text. Muted carries every caption, trust count and helper line.
- **Hairline** (`line`) and **Strong Hairline** (`line-strong`): dividers, card borders, dashed area rings, empty slot cells, ticket perforations. In dark mode both turn faint lime.

### Map palette (MapLibre)
Native must restyle the OpenFreeMap street style with `map-land`, `map-road`, `map-park` and `map-area` (with `line-strong` as the dashed area ring), in light and dark, rather than shipping the default OSM colours. Water, buildings and labels are an open item.

### Named Rules
**The Lime Is Live Rule.** Lime marks only what is live or near: a distance band, a running countdown, a filled slot, a count of nearby lapak, the active tab, the one primary action on dark. On dark ground no more than one large lime-family fill appears per screen (Deep Lime for the primary action); everything else selected or active carries lime as ink on Moss Wash. On light ground lime appears as a small fill carrying `on-lime` text, or as figures on forest; never as lime text on canvas, and never as a large light-mode panel.

**The Forest Holds Money Rule.** Anything that holds money or a deadline (the 5-minute checkout hold, the slot meter, the primary pay or confirm action) sits on forest. A forest panel is the signal that something is at stake.

**The Photos Stay Cream Rule.** Item photo beds do not follow dark mode into dark green: they stay cream (`photo-dark`, `photo-alt-dark`) so a seller's real photo, and the espresso sketch stand-in, look the same in both themes. Only UI surfaces go dark.

**The Area Not Address Rule.** Sellers follow the web's Seller Discovery Marker (ADR 0019, team decision 2026-11-28): a forest disc with the seller's initials and a lime count of their discoverable listings, placed at a stable coarse area inside a faint dashed area ring, never at the Home Anchor. Overlapping sellers merge into one Seller Marker Group showing a people icon and the seller count, kept at their existing position. The legend "Penanda = area lapak, bukan rumah" is always visible over the map. Points are allowed only for the viewer's own position and for a chosen public handover point inside a ticket.

## Typography

**Display Font:** EB Garamond (with Georgia, serif)
**Body Font:** Platform face: SF Pro Text on iOS, Roboto on Android (with system-ui, sans-serif)
**Label/Mono Font:** JetBrains Mono (with ui-monospace, Menlo, monospace)

**Character:** A bookish serif for screens and people against a precise mono for figures; the platform face does the quiet work in between so each OS feels native. The pairing reads as a neighbourhood notice board printed properly.

### Hierarchy
- **Display** (EB Garamond 600, 32px, 1.05, -0.005em): the screen title on tab roots ("Lapak tetangga", "Lapak saya").
- **Headline** (EB Garamond 600, 30px, 1.08): the item name on the detail screen.
- **Headline Person** (EB Garamond 600, 28px, 1.05): the member's own name on Akun.
- **Title** (EB Garamond 600, 24px, 1.1): ticket segment heads ("Siap serah terima").
- **Title Section** (EB Garamond 600, 23px, 1.15): in-screen section heads ("Pesananmu", "Barangmu", tier ladder head).
- **Title Seller** (EB Garamond 600, 21px, 1.1): the seller's public name at the head of each lapak row on Beranda.
- **Nav Title** (platform 600, 17px): pushed-screen nav bar titles and compact names in the chat header.
- **Button** (platform 600, 17px; Android 500, 16px): primary and secondary actions.
- **Body** (platform 400, 16px, 1.4): all running text, fact rows, chat bubbles, list rows.
- **Label Chip** (platform 500, 15px): category chips and quick replies; also the seller marker initials and group count (600).
- **Caption** (platform 400, 14px, 1.45): trust counts, helper notes, condition lines, notices.
- **Micro** (platform 500, 12px): map legend, bubble timestamps, "you" tag.
- **Tab Label** (platform 500, 11px; Android 12px): tab bar labels.
- **Mono Meter** (JetBrains Mono 600, 36px, tabular): slot count "3/5" on the slot meter.
- **Mono Countdown** (JetBrains Mono 600, 32px, tabular): the checkout hold clock.
- **Mono Price** (JetBrains Mono 600, tabular, inherits size): every rupiah figure, ticket deadlines and handover time windows.
- **Mono Tag** (JetBrains Mono 600, 13px; large 18px): price tag text and the band chip.

### Named Rules
**The Twenty-One Rule.** EB Garamond is used at 21px and above only. When a screen title or a seller name appears below that (nav bar, seller card on the detail screen, chat header), it switches to the platform face at 600 weight rather than shrinking the serif.

**The Figures Are Mono Rule.** Rupiah amounts, countdowns, deadlines, handover time windows, distance bands and slot counts are JetBrains Mono with tabular numerals. Counts of people and handovers, and the seller-group count, stay in the platform face; the listing-count badge on a seller marker is mono: mono means "exact amount or time", not "any number".

**The Platform Face Rule.** UI text is the OS face (SF Pro on iOS, Roboto on Android), never the web's Inter. Brand voice comes from Garamond and mono, not from replacing the system font.

## Layout

A single-column phone layout on a 16px gutter, built for one hand. Tab roots carry a five-section tab bar (Beranda, Pesanan, Lapak saya, Chat, Akun); pushed screens hide it and pin an action bar to the bottom (surface fill, top hairline, 12px top padding, home-indicator clearance) holding the one primary action and a one-line muted helper: either when the action becomes active, or a reassurance about where the money is (on checkout, that it is held by the payment partner until both confirm the handover).

Beranda reads top to bottom: Display title, a 236px real street map inset by the gutter, a horizontally scrolling chip row, then lapak rows. Each lapak row bleeds its photo rail off the right edge (left gutter only) so the rail visibly continues; rows are separated by a hairline. Rails hold 132px square items with a 12px gap and end in a dashed "more in this lapak" tile.

Spacing runs on a 4px base: 4 (icon to label), 8 (chip gaps, button stacks), 12 (row internals, rail gap), 16 (gutter, card padding), 24 (section breaks). Intermediate 10, 14 and 18px appear inside components only. Touch targets are at least 44px (chips, round map buttons, list rows 56px, primary buttons 54px). All type sizes are in dp for React Native and must honour OS font scaling.

Platform variants share the tokens but follow each OS: iOS uses a 84px surface tab bar with tinted active labels and a centred 17px nav title; Android uses an 88px `surface` navigation bar with a hairline top border and a 64x32 forest pill indicator (Moss Wash with a lime icon in dark mode), 40px chips at 10px radius, a 16px map radius and 500-weight buttons.

## Elevation & Depth

Flat by default. Depth comes from tonal surfaces (canvas, surface, bed, forest) and 1px hairlines, not shadows. Shadows are reserved for objects that float over another layer: map controls and seller markers over the map, the price tag over a photo, and the FAB over the list. In dark mode floating map objects switch to a deeper black shadow. On native, translate each shadow to iOS shadow props and an Android `elevation` of similar weight.

### Shadow Vocabulary
- **Map control** (`box-shadow: 0 2px 8px rgba(23,60,43,.18)`; .16 for the location pill, .14 for the legend): round refresh button, location pill, legend.
- **Seller marker** (`box-shadow: 0 3px 8px rgba(23,60,43,.28)`): the forest initials marker over the map.
- **Hanging tag** (`filter: drop-shadow(0 2px 3px rgba(23,60,43,.22))`): the price tag lifted off the photo bed.
- **FAB** (`box-shadow: 0 8px 18px -4px rgba(23,60,43,.4)`): the add-item button on Lapak saya.
- **Dark float** (`box-shadow: 0 3px 8px rgba(0,0,0,.5)`): map controls and counts in dark mode.

### Named Rules
**The Float Only Rule.** A shadow means "this sits on top of something else". Cards, tickets, lists and panels in the flow are flat with a hairline border.

## Shapes

Soft, generous corners that nest: 8px band chip, 10px slot cell and Android chip, 12px thumbnails, 16px photo beds, 18px cards, 20px hold banner, 22px map, ticket, slot meter and tier ladder, and full pills for buttons, chips, avatars and map controls. Chat bubbles are 18px with a 6px tail corner on the speaker's side.

Two silhouettes are the brand. The **tag** is a pointed shape (a flat rectangle with a 9px arrow point on the left, 12px when large), tilted -4deg from its left edge, with a 6px punched hole and an espresso string curving up off the photo. The **ticket** is a rounded panel cut into segments by 2px dashed perforations, with a half-circle notch (22px) punched into each side of every perforation, filled with the canvas colour.

Dashed lines mean "not a fixed thing": seller areas, empty slot cells, the "more" tile, the waiting primary button.

## Components

### Buttons
Full-width, pill-shaped and confident; one primary per screen.
- **Shape:** full pill (54px tall, radius half the height).
- **Primary:** forest with on-shell text, 17px 600 (Android 16px 500). In dark mode it becomes Deep Lime (`primary`) with `on-primary` text.
- **Waiting (not yet active):** cream bed fill, muted text, 1px dashed strong hairline border, with a helper line beneath saying when it unlocks (for example within 100 m of the point at the agreed time).
- **Secondary:** transparent with a 1px strong-hairline border and ink text; may shrink to content width beside the primary (the Chat button in the ticket's action bar).
- **Warning text button:** no fill, `warn-ink` text at 15px 600 with an alert icon, 44px tall. Used for the problem path ("Ada masalah dengan barang?") in the ticket action bar, below the primary On native this is `Button variant="warn"`; it sits on the Periksa barang screen, the only place the buyer can raise a claim.
- **FAB:** forest with cream (`photo`) plus and label, 56px, plus icon and label "Tambah barang"; Deep Lime with `on-primary` text in dark mode. It is the single primary action of Lapak saya. (Was lime in light mode: a large lime fill on light ground broke The Lime Is Live Rule and fought the forest tab pill beside it.)
- **Secondary row action** (e.g. "Tarik"): ink text in a 36px pill with a strong hairline. Not amber: amber means a problem or a hold, and the confirmation dialog carries the weight of a removal.
- **Focus:** every control shows a 3px `focus` outline at 2px offset (forest on light, lime on dark). No hover states; this is a touch product.

### Chips
- **Style:** 44px pill, surface fill, 1px strong hairline, 15px 500 platform text.
- **State:** selected is forest with on-shell text; in dark mode Moss Wash (`selected`) with lime ink and a 1px `selected-line` border. Android chips are 40px with 10px corners. Quick-reply chips in chat use the lime wash with a lime-line border.

### Band Chip (signature)
The only way distance is ever shown: a small lime tag in mono 13px 600, 8px radius, reading a Distance Band (`< 1 km`, `1–3 km`, `3–5 km`, `5–10 km`), pushed to the right end of the seller row. Never an exact distance.

### Hanging Price Tag (signature)
On every item photo. Surface-coloured pointed tag, mono 600 price (13px on rails, 18px large on the detail photo), tilted -4deg, punched hole at the point, espresso string arcing up at 55% opacity, lifted with the hanging-tag drop shadow. On native, draw the tag outline with react-native-svg (no clip-path in React Native) and rotate the container.

### Photo Bed
Cream `photo` panel (16px radius; edge-to-edge on the detail screen, 360px tall) holding the item image. Rails alternate `photo` and `photo-alt`; the bed stays cream in dark mode. Sketches sit inset 7% (14% on detail) and are pre-coloured image assets: the landing sketches were recoloured offline so pencil strokes are espresso `sketch-ink` and the fill stays near cream, alpha kept (provenance in `design/assets/PROVENANCE.md`). They render as-is in both themes with no runtime filter or tint; on native, show them as plain images and do not apply `tintColor`, which would flatten the cream fill. Real photos will replace sketches without changing the bed or tag.

### Cards / Containers
- **Corner Style:** 18px for cards and grouped lists, 22px for signature panels.
- **Background:** surface on canvas; forest for money and time panels.
- **Shadow Strategy:** flat (see Elevation).
- **Border:** 1px hairline.
- **Internal Padding:** 14 to 16px; grouped list rows 56px tall with 14px side padding and hairline separators.

### Segmented Ticket (signature)
One transaction, one ticket. Surface panel, 22px radius, hairline border, segments of 16px padding divided by dashed perforations with canvas-filled side notches. Segment one: Title ("Siap serah terima") and the mono countdown plus its exact deadline. Segment two: handover point (pin) and time window (clock, mono). Segment three: the item thumbnail, a muted line that the money is held by the payment partner, and the mono total. Below the ticket sits a vertical step list (28px dots: done is forest with a lime check, current is a 7px forest ring, future is a strong-hairline ring). The pinned action bar holds Chat (secondary), the primary handover action with its helper line, and the "Ada masalah dengan barang?" problem path as an amber text button, so the way out is always visible.

### Slot Meter (signature)
A forest panel (22px radius) on Lapak saya: label left, mono 36px lime count with a smaller on-shell "/5" right, then one 40px cell (10px radius) per slot, five per row, where filled cells are lime and empty cells are dashed faint on-shell outlines. The count follows the quota: tier (Basic 5, Verified 10, Trusted 20) plus up to 5 paid extra slots, so up to five rows. A plain-language line says how many slots come from the tier and how many were bought, and an outlined on-shell pill button ("Tambah 1 slot, Rp5.000") buys a permanent extra slot after a confirmation dialog; it disappears at 5 extra slots.

### Hold Banner
The 5-minute checkout hold: a forest panel, 20px radius, with the mono 32px lime clock and a one-sentence explanation in on-shell text.

### Map Markers
- **Seller area ring:** a circle of `map-area` fill with a 1.5px dashed strong-hairline ring (about 96 to 112px), marking the coarse area; the marker sits at its centre.
- **Seller marker:** 46px forest disc with a 2px surface ring, the seller's initials in lime platform 600 text, and a 22px lime mono badge (top right) counting that seller's currently filtered listings. Accessible label "Rani W., 4 barang".
- **Seller Marker Group:** the same forest pill widened, a people icon plus the seller count (not the listing count), accessible label "Grup N penjual di area ini".
- **You:** 18px `you` dot with a 3px white ring.
- **Controls:** location pill (36px, top-left, pin icon plus place and time), round 44px refresh button (top-right), legend pill (32px, bottom-left) and OpenFreeMap attribution.

### Status Pills and Notices
- **Pills (26px):** live (handover green), held for checkout (amber, clock icon), sold (cream, muted).
- **Grade pill (32px):** handover green with a check icon, "Kondisi: Baik".
- **Changed notice:** lime wash, lime-line border, 14px radius, info icon; arrives with a single 1.8s lime-to-wash fade (`cubic-bezier(.16,1,.3,1)`) when motion is allowed.
- **Held notice:** amber panel with a pause icon explaining, without threat, why a chat message was not sent.
- **Info notice:** surface fill, 1px strong hairline, ink caption text, 14px radius. For neutral guidance such as "tautan sudah dikirim" or "verifikasi simulasi". (Was lime wash; lime on a note that is neither live nor near broke The Lime Is Live Rule.)

### Inputs / Fields
- **Style:** 50px pill field, surface fill; the chat composer field shows a 1.5px `warn-line` stroke when it contains filtered content, with the offending fragment highlighted on `warn-bg`.
- **Send:** 50px forest circle with a lime send icon.

### Navigation
- **iOS:** surface tab bar, 84px, hairline top border, 24px stroked icons over 11px labels; active is forest 600 (lime in dark). Back is a forest chevron plus label.
- **Android:** `surface` navigation bar, 88px, hairline top border, 12px labels; the active item is a small logo tile: a 64x32 forest pill behind a cream (`photo`) icon, with a forest label. In dark mode the pill is Moss Wash (`selected`) with a lime icon and lime label. (Was a `bed-alt` bar with a lime pill; the warm cream fought the cool mint canvas, and a large lime fill on light ground broke The Lime Is Live Rule.)
- **Badges:** a small count pip on the Chat tab.

## Do's and Don'ts

### Do:
- **Do** show every item inside its seller's lapak row (avatar, public name, handover counts, band chip, rail).
- **Do** hang a mono price tag on every item photo, on rails and on the detail photo.
- **Do** show distance only as a lime band chip (`< 1 km`, `1–3 km`, `3–5 km`, `5–10 km`).
- **Do** draw sellers with the web's initials marker and listing-count badge at a coarse area, group overlapping sellers, and keep the legend "Penanda = area lapak, bukan rumah" visible.
- **Do** restyle the MapLibre street map with the `map-land`, `map-road`, `map-park` and `map-area` tokens in both light and dark.
- **Do** put money and deadlines on forest panels and set every figure in JetBrains Mono with tabular numerals.
- **Do** keep one primary action per screen, pinned to the bottom, with a muted helper line that says when it unlocks or where the money is held.
- **Do** use the platform face for UI text and switch Garamond to the platform face below 21px.
- **Do** label example fees, slot prices and tier numbers as examples until the product decides them.

### Don't:
- **Don't** place a seller marker at the Home Anchor or scatter grouped sellers into invented positions, and don't show an exact distance anywhere.
- **Don't** lay items out as an anonymous two-column product grid.
- **Don't** use Inter or any other web font for UI text in the app.
- **Don't** put lime text on light canvas or use lime as a large light-mode panel.
- **Don't** add shadows to cards, tickets or lists in the flow.
- **Don't** ship the default OSM map colours.
- **Don't** use espresso sketch ink for UI text.
- **Don't** darken item photo beds into the dark-mode greens; photos sit on cream in both themes.
