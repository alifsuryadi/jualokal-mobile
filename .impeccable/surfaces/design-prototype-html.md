---
version: 1
slug: "design-prototype-html"
primary_target: "design/prototype.html"
related_targets: []
---

# Surface: app prototype (key screens)

Scope: HTML phone-frame prototype of the Jualokal mobile app's key screens (Beranda, detail barang, checkout, detail transaksi, quick chat, kelola lapak, akun & tier). Mode: Operate. Native target later: Expo React Native, adaptive Android/iOS.

Audience and job: ordinary neighbours finding, buying and selling secondhand items within 10 km, one-handed on a phone, in Bahasa Indonesia.

Constraints: real street map; Distance Bands only; no seller location; quick chat filters contact details; transaction finishes within 3 days; 5 listing slots at Basic tier.

Unresolved: fee %, slot price, tier thresholds, gateway.

## Direction contract

THESIS: Beranda is a row of neighbours' lapak, not a feed of anonymous products; every item is seen as belonging to a nearby, accountable person. Refuses the category's infinite two-column product grid.

OWN-WORLD: Pond family. Mint canvas #f4fbef, forest #173c2b shell surfaces, lime #ccfb5e for the one live thing (band chip, active slot, primary action on dark), cream #f7f1e5 photo beds, espresso #31130d for illustration ink. EB Garamond for screen titles and seller names, JetBrains Mono only for money, countdowns, bands and slot counts. UI text uses the platform face (SF Pro on iOS per ios.md, Roboto on Android per android.md) instead of the web's Inter; Garamond and mono carry the brand. Illustration ink is espresso, baked into the sketch assets offline (pencil strokes mapped to espresso, fill kept near cream; see design/assets/PROVENANCE.md); photo beds stay cream in both themes because real listing photos are never recoloured. Signature: the hanging thrift price tag (punched hole, mono price) on every item photo; transactions as a segmented ticket.

STORY: The visitor sees neighbours nearby on a real map, opens a lapak, inspects an item honestly described, pays in-app with the fee visible, and follows one ticket until both confirm the handover.

FIRST VIEWPORT: Beranda: serif title, then a real street map carrying a location pill and refresh button, seller markers as on the web (ADR 0019, team choice 2026-11-28): forest initials disc with a lime listing-count badge at a stable coarse area inside a faint dashed ring, overlapping sellers grouped with a seller count, and a legend "Penanda = area lapak, bukan rumah"; category chips; then lapak rows (avatar, public name, trust counts, band chip, photo rail with hanging tags). Tab bar of five sections (Beranda, Pesanan, Lapak saya, Chat, Akun); selling lives in Lapak saya as its single primary action, since ios.md allows tabs for sections only and android.md allows one primary action per screen. Pushed screens hide the tab bar.

FORM: Lapak tetangga, position 5 of my ordered list; seed:36378dcae4734f39

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
