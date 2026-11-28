# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Stack

Expo (React Native) + TypeScript + expo-router, one codebase for Android and iOS. Maps via
MapLibre React Native with OpenFreeMap street tiles (a real street map, same source as the web).
Backend: Firebase Auth + Firestore, with privileged writes through Cloud Functions shared with the
web app (built by the mobile owner). Design prototypes are HTML phone frames in `design/` before
native implementation.

## Users

Ordinary neighbours in Indonesia ("warga sekitar umum"): anyone who wants to let go of usable
secondhand personal items, or pick some up, without shipping or travelling far. They use the app
on a phone, often one-handed, at home or walking to a nearby handover point. Not a specialist
thrift-collector audience; many are not tech-savvy.

## Product Purpose

Jualokal is a private, hyperlocal marketplace for accountable people to buy and sell portable
secondhand goods near home. It removes shipping and long-distance coordination while protecting
seller privacy: verified members only, app-only payment held by a payment partner, a
seller-chosen nearby handover point, and two-sided handover confirmation. Success: a buyer finds
an item within 10 km, pays in the app, meets at an agreed point within 3 days, both confirm, and
the seller is paid — with no one's home location exposed.

## Positioning

Unlike Facebook Marketplace, OLX or Carousell, Jualokal never shows a seller's location or exact
distance, never lets strangers swap phone numbers or pay outside the app, and only admits
identity-verified members. Trust comes from objective handover counts and tiers, not stars or
reviews. The website leans toward thrifting; the app serves the everyday neighbourhood swap.

## Operating Context

- Buyer: opens the app, grants location while in use, browses a street map of seller markers
  within 10 km (distance shown only as bands), filters by category, opens a listing, checks out
  (5-minute hold), pays via payment gateway.
- Seller: activates selling by privately pinning a self-chosen starting point (meeting note: "maks 3 km"; whether that is the handover zone is unconfirmed),
  adds a payout destination, lists items with at least 3 photos, condition grade and defects.
- Transaction: quick chat (templates plus free text, with contact/link/address/bank filtering)
  tied to the transaction, schedule a handover point and time, finish within 3 days (start of the
  window unconfirmed), presence
  check within 100 m, inspect against the purchase snapshot, both confirm or raise a mismatch.
- Handover hours 07:00–22:00 WIB; public, well-lit points after 18:00.

## Capabilities and Constraints

- Interface language: Bahasa Indonesia (English later). Rupiah prices, metric distances, 24-hour WIB.
  Member-written text is never auto-translated.
- Tiers: Basic, Verified, Trusted (meeting names). Sellers get 5 listing slots at the base tier; more
  after tier-up or by buying extra slots. Whether Basic means identity-verified or unverified is
  unconfirmed; the prototype assumes all members are identity-verified. Revenue: transaction fee plus paid listing slots.
- Categories: clothing, accessories, small electronics, books, toys, hobby equipment, portable
  household goods. One portable item per listing; fixed price, no negotiation, no delivery.
- Map markers follow the web (ADR 0019, decided 2026-11-28): seller initials plus a listing-count
  badge at a stable coarse area, grouped when overlapping, never at the home anchor.
- Privacy invariants: home anchor never sent to clients; buyers see Distance Bands only
  (cut-offs undecided; the prototype uses < 1 km, 1–3 km, 3–5 km, 5–10 km); browsing location never stored as history.
- Undecided: fee percentage and who pays it; slot price; tier thresholds and the meaning of Basic;
  payment gateway (Midtrans or Xendit) and sandbox vs live; start of the 3-day window and the
  expiry/refund rule; meaning of the 3 km seller limit; band cut-offs; whether buyers may ask
  (templated) questions before paying.

## Brand Commitments

- Name: Jualokal. Shares the visual family of the web landing ("Pond" refresh): forest `#173c2b`,
  lime `#ccfb5e`, canvas `#f4fbef`, cream `#f7f1e5`, espresso `#31130d`; EB Garamond display, JetBrains Mono
  for figures. The web uses Inter for text; the app uses the platform face (SF Pro / Roboto) per
  iOS and Android guidance. The app should feel like the same brand, not a new one.
- Voice: plain, calm, specific Bahasa Indonesia; rules are explained, never threatening.

## Evidence on Hand

- Web repo `beb3k/jualokal` (`dev`): product contract `docs/PRODUCT.md`, glossary `CONTEXT.md`,
  ADRs, landing sketch illustrations in `public/landing/pond/`.
- No real listing photographs yet (owner will supply). No real users, transactions, testimonials
  or metrics: never fabricate any. Prototype content is clearly fictional.

## Product Principles

1. Privacy is the product: never reveal where a seller lives, even indirectly.
2. Everything stays in the app: payment, chat, scheduling and confirmation.
3. Trust is earned through completed handovers, not opinions.
4. Close means close: a short walk or ride, finished within 3 days.
5. Explain each rule at the moment it matters, in plain words.

## Accessibility & Inclusion

Audience includes older and less tech-savvy neighbours: large touch targets, readable type sizes,
supports OS font scaling, sufficient contrast outdoors in daylight, no colour-only status.
