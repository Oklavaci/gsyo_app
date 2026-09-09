# Changelog

## 1.0.1 — 2026-09-08

### Improved
- Refined all five primary screens, navigation icons, mobile spacing and contrast.
- Added clear contribution and valuation actions, accessible form labels and close controls.
- Simplified account menu, optional transaction costs and governance ordering.
- Removed the misleading fixed six-member approval reference.
- Updated setup, seed and Android release documentation; excluded local configuration from build uploads.

### Verified
- TypeScript, ESLint and 73 domain tests pass.
- Android bundle export and phone-sized web UI checks pass.
- Live database and native-device verification remain outstanding; see docs/UI_REFINEMENT_REPORT.md.

## Earlier MVP work

Condensed project history:
- Added Supabase authentication, club creation and membership roles.
- Added contributions, unit/NAV calculations, portfolio transactions and valuation entry.
- Added realized-profit distribution estimates and financial domain tests.
- Added meeting/decision creation and development database seeding.
- Fixed founder-manager assignment and invited-member activation.
- Made investment mandates informational by product decision.

These entries summarize implementation history, not a claim that every live-database path is verified.

## iPhone compatibility follow-up — 2026-09-09

- Added an iOS store/TestFlight build profile with demo mode disabled.
- Accounted for the iPhone home indicator in bottom navigation.
- Enabled iOS keyboard inset adjustment in entry forms and the club wizard.
