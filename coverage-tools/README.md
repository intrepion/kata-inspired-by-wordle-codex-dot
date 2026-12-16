# Authored application coverage

From the repository root with Node.js 24:

```sh
npm ci --ignore-scripts
npm ci --prefix coverage-tools --ignore-scripts
npm run prepare:translation-audits
node coverage-tools/node_modules/playwright/cli.js install --only-shell chromium
node coverage-tools/report.mjs
```

This report instruments authored `src/**/*.ts` before transpilation and combines the
unit and worker test counters with the authored source modules and real entrypoint exercised in Chromium.
All application TypeScript starts with a zero-count map, so untouched source remains
in the denominator. Type declarations, dictionary data files, styles, and tooling are
not app coverage. The separate domain/worker and entrypoint figures identify where the
coverage came from. The old Node-only V8 totals are not directly comparable.

The browser serves a new loopback-only Vite instance on an ephemeral port and blocks
external requests. It saves no pictures and does not contact dictionary sources.
Set `LEXI_SANDBOXED_CHROMIUM=1` on hosts that support Chromium's sandbox.
The pull-request report is informational, not a coverage gate.

Set `LEXI_AUTHORED_COVERAGE_JSON` to a file path to inspect the combined, per-location counters.
