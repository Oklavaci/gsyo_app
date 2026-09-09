# Group Finance

A mobile app for private investment clubs: member contributions, unit-based ownership, portfolio records and club decisions. Built with Expo SDK 57, React Native, TypeScript and Supabase.

This app records club activity; it does not move money or execute trades. Investment mandates are informational reminders and do not block manager activity.

<img width="1500" height="750" alt="ChatGPT Image 8 Eyl 2026 22_33_59" src="https://github.com/user-attachments/assets/dae9ee12-198e-4a42-a828-b7a036bc2e6b" />



## Run locally

Use Node.js 22.13 or newer and npm. From the project directory:

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env` with your Supabase project URL and public anon key. Keep `EXPO_PUBLIC_DEV_MODE=false` for real accounts and database-backed data. Never put a service-role key in an EXPO_PUBLIC variable.

For a new Supabase project, apply the SQL files in `supabase/migrations` in filename order. With the Supabase CLI installed and the correct project linked, use `supabase db push`; review the target before applying migrations.

```powershell
npm run web
# Or start Metro for your phone / Android emulator:
npm start
```

An installed release APK runs independently of the local development server. It needs an internet connection for Supabase.

## Demo mode

To preview the UI with in-memory sample data, without signing in:

```powershell
$env:EXPO_PUBLIC_DEV_MODE = 'true'
npm run web -- --clear
```

Stop the server with Ctrl+C. To return to the normal settings in .env:

```powershell
Remove-Item Env:EXPO_PUBLIC_DEV_MODE -ErrorAction SilentlyContinue
npm run web -- --clear
```

Demo changes reset on reload. The current fixtures have a known cash/valuation mismatch and are suitable for UI exploration, not accounting acceptance tests. Some setup flows still require Supabase.

## Seed a development database

Use only a disposable development/test Supabase project:

```powershell
Copy-Item .env.seed.example .env.seed
# Edit .env.seed with the test project URL, service-role key and SEED_CONFIRM.
npm run db:seed
```

The seed creates a fictional six-member club and prints login details. Keep these private. The app reads .env; the seed script separately reads .env.seed. Both files are ignored by Git and excluded from cloud build uploads.

## Screens and roles

- **Home:** portfolio overview, ownership and contribution shortcut.
- **Club:** member roster, roles, ownership and contributed amounts.
- **Portfolio:** holdings, allocation, manager price entry and distribution estimates.
- **Activity:** contributions and investment records with details.
- **Governance:** meetings, decisions/voting, protocol and investment reminders.

Members can record their own pending contributions. Managers can record investment transactions and asset valuations. Admins manage club setup and governance; admin status does not itself make someone the portfolio manager. Live database permission testing is still required before broader rollout.

## Checks

```powershell
npm run typecheck
npm run lint
npm test -- --runInBand
npx expo export --platform android --output-dir dist/android
```

At the UI refinement checkpoint: TypeScript and ESLint passed, all 73 domain tests passed, and Android bundling passed. Phone-sized browser testing is not native device or live-Supabase testing.

## Android APK

The release profile creates a signed APK for direct installation, with demo mode disabled and incrementing Android version codes. It uses the existing EAS project's preview environment for Supabase public configuration.

Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in that EAS environment before building. These values are public client configuration; service-role credentials must never be uploaded or bundled.

```powershell
npx eas-cli login
npx eas-cli build --platform android --profile release
```

Download the completed APK from the EAS build page on your Android phone and allow installation from your browser if prompted. Keep the existing signing key to install updates over previous versions. This profile is for direct installation, not a Google Play listing.

## Project layout

| Directory | Purpose |
| --- | --- |
| app/ | Expo Router screens and navigation |
| components/ | Shared UI, cards and forms |
| hooks/ | Authentication, active club and screen summaries |
| services/ | Supabase data access and write orchestration |
| domain/ | Decimal-based financial and voting calculations |
| supabase/migrations/ | Schema, triggers and RLS policies |
| scripts/ | Development database seed |
| tests/domain/ | Financial and governance unit tests |
| docs/ | Verification notes and historical reports |

## Release limitations

The UI has been refined, but the whole application is not yet certified production-ready. Outstanding checks include demo-fixture reconciliation, live Supabase authorization/persistence tests and testing the APK on an Android device. Financial writes span multiple service calls; concurrency/atomicity needs a separate backend review.

See [verification notes](docs/UI_REFINEMENT_REPORT.md) and the [changelog](CHANGELOG.md). Earlier audit reports are archived for context, not evidence of current verification.

## iPhone / iOS

The shared React Native app targets iPhone as well as Android (Expo SDK 57 requires iOS 16.4 or later). Forms adjust their scroll area for the iOS keyboard, and the bottom navigation reserves the home-indicator safe area.

For TestFlight/App Store distribution, use an Apple Developer Program account and signing credentials:

```powershell
npx eas-cli build --platform ios --profile ios-release
# After a successful signed build, submit when ready:
npx eas-cli submit --platform ios
```

The ios-release profile uses the existing EAS preview environment for Supabase configuration, disables demo mode, and increments the iOS build number. A signed iOS build and a real-device test are required before claiming verified iPhone support. APK files cannot be installed on iPhones. Cloud iOS builds can be started from Windows; running Apple's iOS Simulator locally requires macOS/Xcode.
