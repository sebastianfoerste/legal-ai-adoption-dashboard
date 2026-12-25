<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Legal AI Adoption Dashboard

Mock post-sales dashboard for steering legal-AI adoption (Account Health, Adoption
Blockers, Product Feedback Queue). All data is synthetic — never add real client, firm,
or personal data.

## Layout
- `data/*.json` — synthetic accounts, blockers, feedback. Validated by Zod at load.
- `lib/schema.ts` — Zod schemas and inferred types (single source of truth for shapes).
- `lib/health.ts` — the adoption health score. Pure, transparent formula. Unit-tested.
- `lib/count-windows.ts` — the window and lag stated beside every count. A window the data
  does not state, and every lag, reads "not captured", never 0 or a guess.
- `lib/attribution.ts`: the seats the workflow records speak for, and whether they agree with
  the account records. A group that is not interpretable gets no benchmark band.
- `lib/unknown-not-zero.test.ts`: classifies every exported function under `lib/`. A new one
  that returns a figure needs a case for missing input and one for a real zero.
- `lib/data.ts` / `lib/aggregate.ts` — typed data access and per-account aggregation.
- `lib/engagement/` — the manager layer, one small module per concern: `schema.ts` (strict
  Zod, every record `synthetic: true`), `interventions.ts`, `adoption-trend.ts`, `value.ts`,
  `value-metrics.ts` (cost per outcome and time saved; the cost rate comes from the reader and
  is never stored or defaulted), `capacity.ts`, `manager.ts`, `expansion.ts`, `renewal.ts`, `customer-review.ts`. All views
  share the as-of date in `as-of.ts`. Rules for this layer: a missing count is `null` and
  renders as "Unknown", never 0; a completed intervention is not a success until evaluated;
  expansion never follows from the health score or from unknown evidence; specialists are
  role labels and are never ranked.
- `lib/evidence/` — the evidence loop: `schema.ts` (every record states its `origin`),
  `loop.ts` (validation, derived outcome status, follow-up comparison, missing observations),
  `private-boundary.ts` (what may be public, what an import of real observations needs),
  `backlog.ts` (the evidence-linked backlog). The store is `data/evidence-loop.json`; the
  Python module in `product-feedback-loop/` reads the same file and the same vocabulary in
  `packages/evidence-loop-contract/`. Rules: delivery status lives only in that store and is
  never derived from rank; a release is not an outcome; observation and interpretation are
  separate fields; a real participant record is never marked synthetic and never enters this
  repository (see `workshop-kit/research/data-handling.md`). Feedback items and interviews
  state an `origin` too, and a record without one is refused. Names are checked against a
  denylist kept in the private store (`PRIVATE_RESEARCH_DENYLIST`); never copy that list,
  or anything from the private store, into this repository.
- `app/` — Server-Component routes: `/`, `/accounts/[id]`, `/accounts/[id]/review`,
  `/blockers`, `/feedback`, `/research` (and the Markdown route `/research/backlog`),
  `/interventions`, `/manager`, `/insights`, `/value`, `/benchmarks`, `/tracker` (edits saved per
  viewer; `docs/SELF_HOSTING.md` says who the viewer is), the Markdown route
  `/insights/report` (`?account=<id>` for a customer review), and the CSV routes
  `/accounts.csv` (the portfolio export; takes the `/` filters) and `/accounts/[id]/usage.csv`.
- `components/` — presentational Server Components; `components/engagement/` holds the
  panels for the manager layer; `components/charts/` holds the SVG charts (no chart library).
  `ListFilters` and `SavedViewLinks` render the list filters and the named views in
  `data/views.json`; `lib/list-filters.ts` and `lib/views.ts` define and validate them. A view
  filters and never ranks people: no owner, specialist or sort parameter.
  `NavLinks` and `app/error.tsx` are the only client components; `lib/client-boundary.test.ts`
  fails if a client component imports the data layer (`ExportButton` is a Server Component
  linking to `/accounts.csv`).

- `scripts/usage-log-adapter.mjs`: the offline import of a usage-log CSV into
  `legal-workflow.event.v1` (`pnpm telemetry:import`, `docs/TELEMETRY_IMPORT.md`). It never
  marks a row synthetic that does not say so.

## Conventions
- TypeScript strict. Any `any` needs an inline justification.
- Server Components by default. Tailwind for styling, no UI library.
- The health-score formula is the one piece of real logic — keep it pure and tested.
  If you change the weights, update `lib/health.test.ts` to match the new arithmetic, raise
  `HEALTH_FORMULA_VERSION` and add a row to section 7 of `docs/MEASUREMENT_DICTIONARY.md`.
- Keep the human-review-gate framing explicit. Never present this as autonomous legal advice.

## Commands
`pnpm dev` · `pnpm test` (Vitest) · `pnpm build` · or the `Makefile` targets. `make check`
is the combined gate: dashboard tests and build, contract and telemetry checks, the
private-data boundary, the feedback module's tests and the workshop kit. After changing
`data/evidence-loop.json` run `pnpm evidence:backlog` and `make -C product-feedback-loop demo`
to regenerate the committed outputs.
