# Group Finance — Investment Club MVP

A React Native (Expo) app for private investment clubs: contributions, NAV/unit-based
ownership, portfolio tracking, mandate enforcement, and governance. See the original
specification for full product scope. This is bookkeeping/governance software — it does
not move money, place trades, or provide investment advice.

## Stack

- Expo + Expo Router + TypeScript (React Native)
- Supabase (Postgres, Auth, Row Level Security)
- `decimal.js` for all financial math — see `domain/`

## Project layout

- `domain/` — pure, unit-tested financial logic (NAV/units, ownership, mandate
  validation, position P/L, distributions, governance voting). No UI or Supabase
  imports here; see `tests/domain/`.
- `services/` — Supabase-backed data access. All writes that touch money or
  ownership route through `domain/` first.
- `app/` — Expo Router screens: auth, the 5 main tabs, the club creation wizard,
  and modal flows (transaction, meeting, decision).
- `supabase/migrations/` — the full Postgres schema, immutability triggers, and RLS
  policies, in order.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a Supabase project (supabase.com), then apply the migrations in
   `supabase/migrations/` in order — either via the Supabase CLI
   (`supabase db push`, from a linked project) or by pasting each file into the SQL
   editor in order.
3. Copy `.env.example` to `.env` and fill in your project's URL and anon key:
   ```bash
   EXPO_PUBLIC_SUPABASE_URL=...
   EXPO_PUBLIC_SUPABASE_ANON_KEY=...
   ```
4. Run the app:
   ```bash
   npm start      # then press i / a / w, or scan the QR code
   npm run android
   npm run web
   ```
5. Run the domain test suite:
   ```bash
   npm test
   ```

## Dev mode (no Supabase, no sign-in)

Set `EXPO_PUBLIC_DEV_MODE=true` in `.env` (no Supabase URL/key needed) and run
`npm run web` / `npm start`. The app skips sign-in entirely and boots straight
into a seeded 6-member club ("Anadolu Yatırım Kulübü") — all 5 tabs, the
activity feed, mandate, and governance are populated with realistic fixture
data computed through the same domain engine the real app uses (see
`dev/fixtures.ts`).

Reads (positions, contributions, roster, governance, ...) and the main write
paths (record a contribution, record a transaction — mandate validation
still runs, schedule a meeting, cast a vote, approve a protocol) work against
an in-memory store that resets on reload. The club-creation wizard and
mandate/manager-change flows are not mocked — they still call Supabase and
will fail without a real project configured, since dev mode already gives
you an active club to explore.

Never enable this in a real build; it's gated behind an explicit env var and
bypasses `useAuth` entirely (`hooks/useAuth.tsx`).

## Status

Implemented per the spec's own milestone gate ("finish and test the Unit/NAV engine
before portfolio transactions"):

- **Domain layer**: NAV/unit engine, ownership, mandate validation, position P/L,
  distribution calculation, governance voting — all covered by `tests/domain/`,
  including the spec's own worked examples (Member A/B NAV example, the 43.4% BIST
  mandate rejection, 4/6 governance approval, the 25%/₺84,000 distribution example).
- **Database**: full schema, RLS policies for Member/Manager/Admin, and triggers that
  make audit events append-only and lock historical financial records (confirmed
  contributions, activated mandates/protocols) once written.
- **App**: auth, 5-tab navigation, the 9-step club creation wizard, transaction
  recording with mandate validation enforced server-side (not just in the UI),
  activity feed with transaction detail, and governance (mandate/meetings/protocol
  display, decision voting).

Not yet built: meeting decision creation UI (voting on an existing decision works;
creating one from the app is not yet wired up), and no automated component/E2E tests
beyond the domain suite. The transaction/asset picker is a plain text field rather than
a searchable BIST symbol lookup.

## Assumptions made (spec rule 10: pick the simplest consistent interpretation)

- Cost basis includes commission/other fees paid on a BUY; tax is treated as a period
  cost, not part of the asset's cost.
- "Distributable profit" = club net P/L since inception (portfolio value minus
  confirmed contributions), floored at zero.
- There is no separate `governance_rules` table; per-decision-type default approval
  thresholds are captured in the founding Protocol's text and on each `decisions` row's
  own `required_approval_percentage`.
- The club-creation wizard commits everything and activates the club immediately on
  the founder's confirmation, rather than waiting days for every invited member to
  approve the protocol asynchronously before the club can be used. Invited members can
  still add their protocol approval afterwards from the Governance tab.
- Inviting a member requires them to already have a Group Finance account (looked up by
  email via a restricted RPC) — there's no email-invite/signup-token flow in this MVP.
