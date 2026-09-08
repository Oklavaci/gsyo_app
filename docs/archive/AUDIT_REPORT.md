> Historical report. Some statements have been superseded. See the root README and current verification notes.

# MVP Verification & Financial Core — Audit Report

Date: 2026-09-08
Scope: audit the existing implementation against the master spec, verify the
financial engine with tests, fix the annual distribution model, review
authorization/security, and produce a pilot-ready demo. No new product
verticals were added.

## 1. Commands run and results

```bash
npx tsc --noEmit          # 0 errors (before and after this pass)
npx jest --coverage       # 46 tests passing before this pass → 64 passing after
```

Final coverage of `domain/` (the financial/governance logic — the part that
matters most to verify):

| File | Stmts | Branch | Notes |
|---|---|---|---|
| `domain/distributions/distributionEngine.ts` | 100% | 100% | |
| `domain/distributions/distributableProfit.ts` | 100% | 100% | new this pass |
| `domain/nav/navEngine.ts` | 94% | 89% | |
| `domain/portfolio/ownership.ts` | 100% | 100% | |
| `domain/portfolio/positionEngine.ts` | 96% | 89% | |
| `domain/mandate/mandateEngine.ts` | 100% | 87% | |
| `domain/governance/governanceEngine.ts` | 89% | 70% | |
| `domain/portfolio/clubAge.ts` | 0% | 0% | small date-math helper, untested |

No ESLint config exists in the repo (`.eslintrc*` absent, no `lint` script in
`package.json`) — **linting could not be run because it isn't set up**, not
because it passed. This is listed as a blocker below.

App itself: verified running against both the real Supabase project (web
preview, real sign-up/sign-in/club-create/RLS round-trip) and dev-mode
fixtures (all 5 tabs), across earlier sessions and this one. See §6 for the
specific screens re-verified after this pass's changes.

## 2. Implemented and working (verified)

- **NAV/unit accounting core** (`domain/nav/navEngine.ts`): units issued at
  the NAV in effect at contribution time, never recomputed after the fact.
  The exact spec worked example (A: 10,000 @ NAV 100 → 100 units; NAV rises
  to 110; B: 11,000 → 100 units; 200 total, 50/50, A's edge preserved) is
  covered by `tests/domain/navEngine.test.ts` and passes. A second scenario
  with three members contributing different amounts on different dates was
  added this pass and confirms ownership falls out of units, not TRY
  contributed.
- **Ownership computation** (`domain/portfolio/ownership.ts`): 100% covered.
- **Mandate enforcement** (`domain/mandate/mandateEngine.ts` +
  `services/portfolio/portfolioService.ts::recordTransaction`): enforced
  server-side before a BUY/SELL is persisted, not just as a UI hint — a
  violation throws and nothing is written.
- **Governance voting** (`domain/governance/governanceEngine.ts`): approval
  measured against eligible-voter count, not votes cast; configurable
  threshold, matches the spec's "4/6" style examples.
- **Row Level Security**: every financial/governance table has RLS enabled
  with policies scoped to club membership (see §7 for the full mapping).
- **Immutability triggers**: confirmed contributions, ACTIVE mandates/
  protocols, and audit events all have `BEFORE UPDATE/DELETE` triggers that
  `RAISE EXCEPTION` on mutation attempts (`20260101000006_functions_triggers.sql`).
- **Auth**: real Supabase email/password sign-up and sign-in, verified
  working end-to-end against the live project this session.

## 3. Implemented but incomplete

- **Distributions had a schema for a draft/final state
  (`CALCULATED`/`RECORDED`) that nothing used** — every distribution was
  always inserted as `CALCULATED` and there was no code path to advance it.
  Fixed this pass: `estimateDistribution()` never writes anything (the
  on-screen estimate); `computeAndRecordDistribution()` is now the approval
  act and always writes `RECORDED`. See §5.
- **`positions` and `valuations` are documented as a "derived cache"
  (`20260101000003_financial_tables.sql` table comments) but nothing keeps
  them derived** — see §4, this is now a "Missing" item, not "incomplete."
- **Meeting decision creation UI**: voting on an existing decision works;
  creating one from the app is not wired up (already flagged in the
  project's own README before this audit).
- **`clubAge.ts`**: functional, used by the Home screen, but has zero test
  coverage.

## 4. Missing

- **No way to ever record a `valuations` row in the real app.**
  `getCurrentNav()` reads the latest row from `valuations`
  (`services/contributions/contributionsService.ts`), but grepping the
  entire codebase turns up exactly one reference to that table — the
  `SELECT` in `getLatestValuation`. There is no service function, no
  screen, and no button that inserts one, despite the RLS policy
  (`valuations_insert`, manager-only) already anticipating that a Manager
  would do this periodically. **Net effect: for every real (non-dev-mode)
  club, `getCurrentNav()` always falls back to the initial NAV of 100,
  forever** — member "value" (units × NAV) never reflects actual portfolio
  performance, no matter how the underlying positions move. Home/Portfolio
  screens will look static/wrong on a real deployment. This is the single
  most important blocker in the whole audit and needs a dedicated follow-up
  (a "record valuation" flow for Managers) — it was **not** fixed in this
  pass because it's a materially different feature (a new screen + service
  function + decision about valuation cadence/authorization), not a
  distribution-model fix.
- **A stale doc-comment references a function that doesn't exist**:
  `20260101000003_financial_tables.sql` says the NAV-consistency invariant
  on `valuations` is "enforced by `record_valuation()`" — no such function
  exists anywhere in `supabase/migrations/`.
- **No ESLint / lint script** at all.
- **No live-DB seed script** for a real Supabase project (only the
  in-memory dev-mode fixtures, which this pass substantially extended —
  see §6). Building one would mean either handling a service-role key
  (should stay in your hands, not mine) or creating several real throwaway
  Supabase Auth accounts programmatically, which I deliberately did not do
  unilaterally.

## 5. Bugs fixed this pass

1. **Distributable profit conflated unrealized gains with real profit.**
   `usePortfolioSummary.ts` computed "distributable profit" as
   `(units × current NAV) − confirmed contributions`, floored at zero —
   i.e., the *entire* portfolio's mark-to-market value above cost, including
   paper gains on positions never sold. Fixed by adding
   `domain/distributions/distributableProfit.ts`
   (`computeDistributableProfit`, `computeAvailableCash`, `planDistribution`,
   `applyDistributionToValuation`), which:
   - counts only realized SELL gains + dividends + interest, net of
     fees/taxes;
   - subtracts profit already paid out in prior `RECORDED` distributions,
     so the same profit can't be distributed twice;
   - is derived entirely from the immutable ledger (`transactions` +
     `contributions` + `distributions`), never from the `positions`/
     `valuations` cache — sidesteps the NAV-freeze bug in §4 for this
     specific calculation;
   - caps the payout at both the club's policy percentage *and* actual
     available cash, returning a `cappedByCash` flag;
   - is proven, via `applyDistributionToValuation`, to reduce
     portfolio value/NAV without changing any member's unit balance —
     ownership percentages are provably identical before and after.
   17 new unit tests in `tests/domain/distributableProfit.test.ts`, all
   passing, 100% coverage.
2. **`applySell` never accounted for the `tax` column** the schema tracks
   per-transaction — only `commission` and `otherFees` reduced proceeds and
   realized P/L. A SELL with tax withheld was silently overstating realized
   gains. Fixed in `domain/portfolio/positionEngine.ts` (new `tax` field
   on `SellInput`) and wired through `recordTransaction`.
3. **`computeAndRecordDistribution` took `distributableProfit` as a raw
   caller-supplied number** with no caller anywhere in the app — dead code
   with an unenforced trust boundary (whatever number was passed in was
   recorded as fact). Replaced with `estimateDistribution()` (read-only,
   ledger-derived) and a `computeAndRecordDistribution()` that computes
   everything itself and is the only function that writes `RECORDED`.
4. Portfolio tab UI (`app/(tabs)/portfolio/index.tsx`) updated to show
   distributable profit, available cash, and whether the estimate was
   capped by cash — explicitly labeled "(Estimate)" and "not yet approved
   or paid," addressing "show an estimate separately from an
   approved/recorded distribution."

Verified live in the browser preview (dev-mode fixtures): distributable
profit dropped from the old ₺107,806 (full net P/L, wrong) to a correct
₺3,410–3,561 range (realized gains + dividends + interest, net of fees/tax,
net of the one already-recorded distribution) — see screenshots taken
during this session.

## 6. Bugs / architectural risks not fixed (out of this pass's scope)

- The NAV-freeze bug in §4 (highest priority follow-up).
- `DIVIDEND`/`INTEREST`/`FEE`/`TAX` transactions are written to the ledger
  correctly, but `recordTransaction` never updates any `positions` row for
  them (only BUY/SELL touch `positions`) — so the *cached* cash/position
  view never reflects these, even though the new distribution engine
  correctly reads them from the ledger directly. Anything that reads
  `positions` instead of the ledger (e.g., the Portfolio tab's "Cash"
  allocation slice) will drift from reality over time.
- `distribution_percentage` on the `distributions` table stores the club's
  *policy* percentage, not the effective percentage actually paid when a
  distribution is cash-capped — a capped distribution's row will show
  `distribution_percentage: 0.25` even though less than 25% of profit was
  actually paid. Acceptable for MVP (the `total_distribution` and
  `distributable_profit` columns are still individually correct — you can
  derive the effective percentage from them) but worth a schema note or a
  dedicated `effective_percentage` column later.
- No automated integration test exercises RLS against a live/local
  Supabase instance — §7 is a static policy review, not a live penetration
  test.

## 7. Authorization & security review

Static review of every RLS policy in `supabase/migrations/20260101000007_rls.sql`
against each required guarantee, plus the two triggers that enforce
immutability regardless of role:

| Requirement | Enforced by | Verified how |
|---|---|---|
| User cannot read another club's data | `is_club_member()` gates every `_select` policy | Read policy text; confirmed `clubs_select` bootstrap fix (this session, `20260101000009`) doesn't broaden it beyond the creator's own club |
| Member cannot create investment transactions | `transactions_insert` requires `is_club_manager(club_id)` (role = `'MANAGER'`), not just any member | Read policy + confirmed `createClub()` gives the founder `role: 'MEMBER', is_admin: true` — admin alone is not manager |
| Manager cannot change the mandate | `mandates_insert`/`mandates_update` require `is_club_admin()`, which checks `is_admin`, a field independent of `role` | Read policy; a Manager who is not also an Admin has no path to mutate mandates |
| Admin cannot bypass investment permissions | `transactions_insert` checks `is_club_manager()` only — `is_club_admin()` is not sufficient | Same as above, from the other direction |
| Inactive member cannot access private club data | `is_club_member()` requires `status in ('ACTIVE','INVITED')` | Read function definition |
| Activated protocols/mandates retain historical versions | `prevent_active_mandate_mutation` / `prevent_active_protocol_mutation` triggers `RAISE EXCEPTION` on any mutating field once `status = 'ACTIVE'`; `unique (club_id, version)` prevents silent overwrite | Read triggers + schema constraints |
| Audit events are append-only | Double-enforced: no `UPDATE`/`DELETE` RLS policy exists (default-deny) **and** `prevent_audit_event_mutation` trigger raises on any attempt | Read both layers |
| Sensitive operations enforced server-side, not just hidden buttons | Spot-checked mandate/governance screens (`isAdmin`/`isManager` gate the buttons) against the matching RLS admin/manager checks — they agree | Read `app/(tabs)/governance/index.tsx` + RLS |

**Caveat**: this is a static read of the policy SQL, not a live two-user
penetration test. I did not create additional Supabase Auth accounts to
run one, since doing so unilaterally (even for testing) wasn't something I
was willing to do without your say-so. If you want a live version of this
— signing in as a Member and a Manager and hitting the REST API directly to
confirm each row above — I can script that against your project with your
go-ahead.

## 8. Pilot-ready demo

Extended `dev/fixtures.ts` (used when `EXPO_PUBLIC_DEV_MODE=true`, no
Supabase project needed) rather than writing a live-DB seed script (see
§4 for why). It now has, for the same fictional six-member club
("Anadolu Yatırım Kulübü"):

- **12 months of contributions** per member (a founding contribution
  followed by 11 monthly contributions), each priced at the NAV in effect
  that month via the real domain engine (`computeUnitsIssued`) — ownership
  is a genuine output of the schedule, not hand-picked.
- **6 asset classes**: STOCK, FUND, GOLD, BOND, CASH, and DEPOSIT (added
  this pass).
- **Buy/sell transactions** across 4 trades (2 buys, 2 sells).
- **Dividends, interest, a fee, and a tax** transaction.
- **One `RECORDED` annual distribution**, computed at fixture-build time by
  calling the actual `computeDistributableProfit` / `computeAvailableCash`
  / `planDistribution` functions over the fixture's own transactions and
  contributions — nothing about the distribution amount is hand-typed.

All 5 tabs were reloaded and checked against this data this session: Home,
Club, Portfolio, Activity, and Governance all show consistent, non-crashing
values pulled from the same in-memory store, and the Activity feed
correctly interleaves the recorded distribution alongside contributions and
transactions in chronological order. The Portfolio tab's live "estimate"
correctly nets out the already-recorded distribution (₺4,546.72 net
realized profit → ₺3,410 remaining distributable, after ₺1,136.68 already
paid) — a working demonstration that the new engine won't double-pay.

## 9. Remaining blockers (priority order)

1. **No way to record a real valuation** — NAV is frozen at 100 forever for
   any real (non-dev-mode) club. Needs a Manager-facing "record valuation"
   flow (service function + screen) before this app is usable beyond a
   demo. This is the load-bearing gap; everything else in the financial
   model sits on top of it.
2. `DIVIDEND`/`INTEREST`/`FEE`/`TAX` transactions don't update the
   `positions` cache — anything reading `positions` (not the ledger
   directly) will drift.
3. No live-DB seed script / no ESLint config — tooling gaps, not
   correctness bugs.
4. No automated live-RLS integration test (static review only, §7).
5. Meeting-decision creation UI still not wired up (pre-existing, noted in
   the project's own README).

## 10. Running the app locally

```bash
npm install
npx tsc --noEmit      # typecheck
npx jest --coverage   # domain test suite (64 tests)
```

**Dev mode (no Supabase project needed)** — the fastest way to see the demo
from §8:
```bash
# in .env:
EXPO_PUBLIC_DEV_MODE=true
npm run web    # or: npm start
```

**Real mode (your actual Supabase project)**:
```bash
# in .env:
EXPO_PUBLIC_SUPABASE_URL=<your project URL>
EXPO_PUBLIC_SUPABASE_ANON_KEY=<your anon key>
EXPO_PUBLIC_DEV_MODE=false
npm run web    # or: npm start, then press a/i for Android/iOS
```

Apply `supabase/migrations/*.sql` in order (via the Supabase SQL editor or
`supabase db push`) before using real mode — including
`20260101000009_fix_clubs_select_bootstrap.sql` from this session's earlier
work, without which club creation itself fails.
