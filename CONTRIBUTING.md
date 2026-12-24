# Contributing

This is a personal, public-safe prototype. Issues, corrections and pull requests are
welcome. Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ground rules

1. **Synthetic data only.** Never add real client, firm or personal data, not even redacted,
   to a fixture, a test, a screenshot, an issue or a pull request. Use labels such as
   "Account F" or "Reviewing senior lawyer", never a person's name. Observations from real
   research participants stay out of this repository
   ([data handling](workshop-kit/research/data-handling.md)).
2. **Deterministic by default.** Same input, same output. No model calls in the scores,
   verdicts or reports.
3. **Unknown is not zero.** A missing figure is `null` and renders as "Unknown" or "not
   captured", never as 0 or a guess.
4. **Not legal advice.** Keep the human-review framing. The dashboard tracks adoption and
   never acts on an account by itself.

[AGENTS.md](AGENTS.md) describes the layout and the rules for each layer. Read it before
changing code: it applies to people as well as to coding agents.

## Set up

You need Node.js 22 or later, pnpm 11 or later and, for `make check`, Python 3.11 or later.

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

No account, key or database is needed. The app opens as a simulated viewer, and what you
save goes to a local `.pglite/` folder that git ignores. See
[self-hosting and sign-in](docs/SELF_HOSTING.md).

## Run the checks

```bash
pnpm test             # Vitest
pnpm lint             # ESLint
pnpm verify:quick     # type check, then Vitest
make dashboard-check  # lint, tests and build
make check            # the above plus contract, telemetry, private-data boundary,
                      # feedback-loop and workshop-kit checks
```

`make check` must pass before a pull request. CI also runs these, which `make check` does not:

| CI step | Local equivalent |
| --- | --- |
| Dependency audit | `pnpm audit --audit-level=high` |
| Accessibility gate | `pnpm exec playwright install chromium`, then `pnpm build && pnpm test:a11y` |
| Python modules on 3.11 | `make feedback-check workshop-check` under Python 3.11 |
| Workflow audit | `uvx zizmor --min-severity medium .github/workflows product-feedback-loop/.github/workflows` (CI pins the version) |

`make check` regenerates files in `workshop-kit/`. If they change, commit them with your
work: CI fails when they are stale.

## Pull requests

- Open the pull request against `main` and keep it to one topic. Say what changed, why, and
  which checks you ran.
- Add or update a test with every change in behaviour. Fix the code when a check fails; do
  not weaken, skip or delete the check.
- If you change the health-score weights, follow the steps under "Conventions" in
  [AGENTS.md](AGENTS.md).
- After changing `data/evidence-loop.json`, run `pnpm evidence:backlog` and
  `make -C product-feedback-loop demo`, and commit the regenerated files.
- Keep the README at 350 words or fewer and list every new guide in
  [docs/README.md](docs/README.md). Tests check both.
- Record user-facing changes under "Unreleased" in [CHANGELOG.md](CHANGELOG.md).
- Do not commit secrets or `.env` files. Releases, tags and deployments are the maintainer's.

## Reporting an issue

Be specific: the page or command, what you expected and what happened. For a figure that
looks wrong, name the account label and the measure as the
[measurement dictionary](docs/MEASUREMENT_DICTIONARY.md) calls it. For security issues see
[SECURITY.md](SECURITY.md), and for the workshop materials
[workshop-kit/CONTRIBUTING.md](workshop-kit/CONTRIBUTING.md).
