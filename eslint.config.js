// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "coverage/*"],
  },
  {
    rules: {
      // This app's entire data layer is "custom hook calls a memoized load()
      // in a useEffect on mount/dependency change" (useHomeSummary,
      // usePortfolioSummary, useClubRoster, useActiveClub, ...). That's a
      // deliberate, established, well-tested convention here, not a bug —
      // rewriting it to satisfy a newer stricter lint rule would be an
      // architecture change, not a lint fix.
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);
