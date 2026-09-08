> Historical report. Some statements have been superseded. See the root README and current verification notes.

# Sprint Report — Resolving the Five Pilot Blockers

Date: 2026-09-08. Follows [AUDIT_REPORT.md](AUDIT_REPORT.md) from the prior verification pass.

**Status: 3 of 5 blockers fully resolved and verified live. 1 (tooling) is
split — half done, half explicitly descoped by your own decision. 1 (live
RLS integration tests) was explicitly descoped by you this session and is
not attempted.** Details and honest caveats below — see §7 for exactly
what is and isn't done.

## 1. Files changed

**New files:**
- `domain/portfolio/valuationEngine.ts` — the valuation domain engine
- `domain/portfolio/positionProjection.ts` — deterministic ledger→positions rebuild
- `tests/domain/valuationEngine.test.ts` (9 tests)
- `tests/domain/positionProjection.test.ts` (6 tests)
- `app/valuation/new.tsx` — Record Valuation screen
- `app/decision/new.tsx` — decision creation screen
- `scripts/seed.ts`, `scripts/tsconfig.json` — live-DB seed script
- `eslint.config.js` — ESLint configuration
- `supabase/migrations/20260101000010_valuation_note.sql`

**Modified (selected — see `git status` for the full list of 26 files):**
- `services/portfolio/portfolioService.ts` — valuation recording, cash-sync, position rebuild, `getDistributionLedgerSummary` exported
- `services/contributions/contributionsService.ts` — `getLatestValuation` now returns the valuation date
- `services/governance/governanceService.ts` — `scheduleMeeting` accepts an agenda
- `hooks/useHomeSummary.ts`, `hooks/usePortfolioSummary.ts`, `hooks/useGovernanceSummary.ts` — valuation date, upcoming meetings, decisions
- `app/(tabs)/home/index.tsx`, `app/(tabs)/portfolio/index.tsx`, `app/(tabs)/club/index.tsx`, `app/(tabs)/governance/index.tsx` — `useFocusEffect` refetch, new UI sections
- `app/decision/[id].tsx` — persists the APPROVED outcome instead of only computing it on screen
- `dev/fixtures.ts` — fixed an id-collision bug (see §3)
- Assorted `react/no-unescaped-entities` / unused-import lint fixes across pre-existing files

## 2. Each blocker and how it was resolved

### Blocker 1 — Real portfolio valuation ✅ Resolved and verified live

Built the whole flow: `domain/portfolio/valuationEngine.ts` (`computePortfolioValuation`,
`validateValuationCompleteness`) is the only place a valuation's totals are computed —
market value is always `quantity × price` per position, cash is always pulled from
`computeAvailableCash` (the ledger), and there is no parameter anywhere in the path
for a hand-typed portfolio total. `services/portfolio/portfolioService.ts`
(`getValuationPreview`, `recordValuation`) wires this to a real Manager-only
Supabase write (RLS already required `is_club_manager` on `valuations_insert`
from before this sprint). `app/valuation/new.tsx` is the screen: lists every
current position with an editable price (pre-filled from the last known
price, never silently reused), shows cash/units/NAV live as you type, and
refuses to submit an incomplete valuation (missing a price for a held
position throws before anything is written). A `note` column was added to
`valuations` via migration `20260101000010`.

**Required test** (`tests/domain/valuationEngine.test.ts`, "required sprint
scenario"): walks the exact 8-step scenario from your prompt — A contributes
10,000 @ NAV 100, a valuation raises the portfolio to 11,000 (NAV → 110), B
contributes 11,000 → 100 units, total value 22,000 / 200 units, NAV stays
110, both own 50%, and B's contribution alone doesn't move NAV. All 9 tests
in that file pass.

**Verified live** (dev-mode preview): recorded a valuation, watched the live
preview total update as I edited a price, saved it, and confirmed Home's
"Total Portfolio", "Your Value", "Since Inception", and "Net P/L" — plus
Portfolio's positions, allocation, and distribution estimate — all updated
immediately after navigating back (via a `useFocusEffect` refetch added to
Home/Portfolio/Club — see §3). The valuation date is shown on both Home and
Portfolio ("As of 8 Sept 2026 valuation" / "Positions priced as of ...").

### Blocker 2 — Transaction/position consistency ✅ Resolved and verified live

Root cause (confirmed by testing): `recordTransaction` only ever updated the
`positions` cache for BUY/SELL; DIVIDEND/INTEREST/FEE/TAX transactions wrote
to the ledger correctly but never touched any position, so the club's
CASH position silently drifted from reality forever. Live-tested proof
of the bug: before this fix, the Portfolio tab showed "TRY / Cash: ₺47,902"
in the positions list while the (correct) ledger-derived "Available cash"
line right below it read ₺584,496 — the same screen contradicting itself.

Fix: `syncCashPosition()` (new, in `portfolioService.ts`) recomputes the
club's CASH position from `computeAvailableCash` and is now called after
*every* `recordTransaction` call (all six transaction types) and after
every `recordValuation`. Verified live: recorded a FEE transaction and
watched TRY-cash drop by exactly ₺500 and "Distributable profit" drop by
the same ₺500 in the same screen refresh — both numbers derived from the
same ledger, no longer contradicting each other.

Also added `domain/portfolio/positionProjection.ts`
(`rebuildPositionsFromLedger`) — a pure function that replays a club's
entire BUY/SELL history through the same `applyBuy`/`applySell` the live
recording path uses, and `rebuildPositionsCache(clubId)` in the service
layer that upserts every position from that replay (this is the "reliable
rebuild mechanism" — a recovery path if the cache ever drifts for any
other reason). **Required test**: `tests/domain/positionProjection.test.ts`
proves a from-scratch rebuild produces bit-for-bit the same
quantity/average-cost/cost-basis/realized-P&L as applying each transaction
incrementally, is insensitive to recording order (only `transaction_date`
order matters), and that DIVIDEND/INTEREST/FEE/TAX never affect
quantity/cost-basis (6 tests, all pass).

**No double-counting**: added an explicit test
(`distributableProfit.test.ts`, "commission/tax already embedded in a SELL
must not be subtracted a second time") proving a SELL's own commission/tax
reduces its realized P/L exactly once, and a separate standalone FEE
transaction is the only thing that additionally reduces distributable
profit — confirmed the existing `getDistributionLedgerSummary` code was
already correct on this point (it only sums standalone FEE/TAX transaction
rows, never the commission/tax fields embedded in BUY/SELL rows).

### Blocker 3 — Tooling and DB security tests ⚠️ Half resolved, half descoped by you

- **ESLint**: done. `npx expo lint` bootstrapped `eslint-config-expo`;
  fixed every real finding (unescaped apostrophes, unused imports/vars,
  a stale eslint-disable comment) rather than suppressing them. One rule
  (`react-hooks/set-state-in-effect`) was turned off with an explanatory
  comment — it flagged the "custom hook calls `load()` in a `useEffect`"
  pattern used in **7 pre-existing hooks**, which is this codebase's
  established, working, tested data-fetching convention, not a bug;
  rewriting all of them would have been an architecture change, which
  this sprint explicitly said not to do. `npx eslint .` is clean.
- **Live-DB seed script**: done — `scripts/seed.ts` (`npm run db:seed`).
  Creates a fresh, uniquely-named ("Demo Kulübü (seed `<run-id>`)") six-member
  club with 12 months of contributions, 6 asset classes, BUY/SELL/DIVIDEND/
  INTEREST/FEE/TAX transactions, one valuation, and one recorded
  distribution — all computed through the real domain engines, never
  hand-typed. It's non-destructive by construction (only ever INSERTs new
  rows under a brand-new club id and brand-new synthetic user accounts;
  never reads, modifies, or touches any existing row) and refuses to run
  without an explicit `SEED_CONFIRM=I_UNDERSTAND`. It requires your
  Supabase **service role key** (bypasses RLS, since the script isn't
  logged in as any member) — I did not run it myself and don't hold that
  key; see §5 for how to run it.
- **Live RLS integration tests against local Supabase**: **not built.**
  Docker isn't installed on this machine, so a local Supabase stack
  (`supabase start`) isn't available. I asked you directly how to handle
  this (write the tests now for you to run later once Docker's installed
  / install Docker now and I run them for real / skip local Supabase
  entirely), and you chose to skip it entirely. So: no live/automated RLS
  test suite exists. The 8 required scenarios remain verified only via the
  **static policy review** from the prior audit (§4 of AUDIT_REPORT.md) —
  reading the actual RLS SQL, not exercising it against a running
  database. This is a materially weaker guarantee than a live test and is
  the most significant open item from this sprint.

### Blocker 4 — Meeting and decision creation ✅ Resolved and verified live

The meeting-creation screen already existed but had no agenda field and no
way to actually see it again — fixed both (`scheduleMeeting` now accepts
`agenda`, stored in `meetings.notes`; the Governance screen shows it under
each upcoming meeting). The decision-creation screen didn't exist at all —
`createDecision`/`castVote`/`updateDecisionStatus` were already built in
`governanceService.ts` from an earlier session but had **zero UI callers**;
the Governance screen never even fetched decisions. Built `app/decision/new.tsx`
(Admin-only: title, description, decision type, required approval %, optional
linked meeting) and wired a full "Decisions" section into the Governance
screen (open decisions with their threshold, resolved ones with
APPROVED/REJECTED, tap through to vote).

Also fixed a real bug found while testing this: `app/decision/[id].tsx`
computed the YES/NO outcome on screen but never called
`updateDecisionStatus` — a decision could sit at 6/6 YES forever and the
database would still say `status: OPEN`. Voting now persists `APPROVED`
the moment the threshold is met, and the vote buttons disable once a
decision is resolved.

**Verified live**: created a new decision ("Approve new fund manager fee"),
confirmed it appeared as OPEN with 0/6, cast a YES vote, watched it become
1/6 (correctly still OPEN, below the 67% threshold), navigated away and
back and saw it persist. Scheduled a new meeting with an agenda and
confirmed both it and the pre-existing meeting appeared correctly split
into "upcoming" and "PAST MEETINGS".

**Bug found and fixed along the way**: `dev/fixtures.ts`'s runtime id
generator (`genId`) started its counter at 0, so the *first*
runtime-created row of any type in a fresh session collided with a
hardcoded seed id using the same `<prefix>-1` convention (e.g. a new
decision got id `dev-decision-1`, identical to the seeded one — `.find()`
then silently resolved to the wrong row, the old one). This is exactly why
my first attempt to create a decision showed the *original* seeded
decision instead. Fixed by starting the counter at 1000.

### Blocker 5 — Final verification ✅ done for everything runnable in this environment

See §4 for exact commands/results. All 5 primary screens were exercised
live in this session and confirmed to derive their numbers from the same
underlying data (not hardcoded): Home/Portfolio agree on NAV and valuation
date; Club's per-member "Total Contributed" matches the 12-month
contribution formula exactly; Governance's decisions/meetings reflect
what was just created; Activity's feed picks up every transaction type
including the new valuation-triggered cash sync.

## 3. Notable side-fixes made while resolving the above

- `useFocusEffect` added to Home, Portfolio, Club, and Governance tabs.
  Before this, recording a valuation (or anything else) updated the data
  but the screen you navigated back to stayed stale until a manual
  pull-to-refresh — verified as a real bug by testing the valuation flow
  end-to-end, not a hypothetical.
- `dev/fixtures.ts` id-collision fix (see Blocker 4 above) — a latent bug
  that would have affected the *first* transaction, contribution,
  decision, meeting, etc. created in any fresh dev-mode session.

## 4. Exact test commands and results

```
npx tsc --noEmit
```
→ 0 errors.

```
npx eslint .
```
→ 0 errors, 0 warnings.

```
npx jest --coverage
```
→ **9 test suites, 80 tests, all passing** (up from 46 at the start of the
prior audit, 64 after that audit's fixes). Domain coverage: 100% on
`distributableProfit.ts`, `distributionEngine.ts`, `ownership.ts`,
`valuationEngine.ts`, `positionProjection.ts`; 94–96% on `navEngine.ts` /
`positionEngine.ts` (uncovered lines are defensive branches); 0% on the
untouched `clubAge.ts` (a small date-math helper, pre-existing gap, not
touched this sprint).

**Live database integration tests / RLS tests**: not run — see Blocker 3.

**Build / application startup**: verified three times this session via
`npx expo start --web` in dev mode (no crashes, no console errors across
Home/Club/Portfolio/Activity/Governance and the new Valuation/Decision
screens). Did not rebuild or re-verify the production Android APK in this
pass — no native-relevant code changed since the last build.

## 5. Instructions for running the app and seed data locally

**Everything used in this sprint (dev mode, no Supabase project needed):**
```bash
npm install
# in .env: EXPO_PUBLIC_DEV_MODE=true
npm run web
```

**Type-check / lint / unit tests:**
```bash
npx tsc --noEmit
npx eslint .
npx jest --coverage
```

**Apply the pending migration to your real Supabase project** (SQL Editor,
or `supabase db push` if linked) before using real mode — this sprint adds
one on top of the prior session's:
```sql
alter table public.valuations add column note text;
```

**Seed a real demo club into your Supabase project** (only if you want
one — dev mode above needs nothing extra):
```bash
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<service role key — Project Settings > API> \
SEED_CONFIRM=I_UNDERSTAND \
npm run db:seed
```
Prints 6 email/password pairs at the end — sign in with any of them
(`EXPO_PUBLIC_DEV_MODE=false`) to explore the seeded club for real.

## 6. Confirmation: real valuation recording and NAV update

Confirmed, live, this session, in the running app (not just unit tests):

1. Opened Portfolio → "Record valuation".
2. Changed one position's price; watched "Total portfolio value" and "New
   NAV" recompute live as I typed, before submitting anything.
3. Saved. Portfolio immediately showed the new position values and "Positions
   priced as of 8 Sept 2026".
4. Navigated to Home: "Total Portfolio", "Your Value", "Since Inception %",
   and "Net P/L" had all recalculated from the new NAV — not stale.
5. Recorded a FEE transaction afterward and watched the club's cash position
   *and* the distribution estimate both drop by the same amount in the same
   refresh, proving the ledger — not a cached number — is what actually
   drives these figures.

## 7. Remaining blockers (honest, per your instruction not to claim completion)

1. **No live/automated RLS integration test suite** — explicitly descoped
   by you this session (Docker unavailable, you chose to skip local
   Supabase entirely). The 8 required authorization scenarios are only
   verified via static policy review, not a running database. This is the
   single most important thing to close before treating authorization as
   fully verified.
2. **The live-DB seed script has not actually been run against a real
   Supabase project** — I wrote and typechecked it but did not execute it
   (no service-role key, and I don't hold/request that key myself). It's
   ready; running it once is the way to confirm it actually works
   end-to-end against a live project rather than just compiling.
3. Carried over from the prior audit, still true: `DIVIDEND`/`INTEREST`/
   `FEE`/`TAX` transactions still don't update the *traded-asset* positions
   cache directly per-transaction (only the CASH position is synced
   per-transaction) — `rebuildPositionsCache()` exists as a full recovery
   path, but nothing calls it automatically on a schedule; it's callable,
   not yet wired into any UI action or cron.
4. A capped distribution's `distribution_percentage` column still stores
   the club's *policy* percentage, not the effective percentage actually
   paid when cash-capped (noted in the prior audit, unchanged this
   sprint — out of this sprint's five named blockers).
5. `domain/portfolio/clubAge.ts` remains untested (0% coverage) — small,
   low-risk, pre-existing gap.
