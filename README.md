# Legal AI Adoption Dashboard

[![CI](https://github.com/sebastianfoerste/legal-ai-adoption-dashboard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sebastianfoerste/legal-ai-adoption-dashboard/actions/workflows/ci.yml)

A tracker for legal-AI adoption in a law firm or in-house team.
It shows how a Customer Success Manager, Legal Engineer, or Innovation lead watches
adoption, catches accounts before they stall, and turns friction into product
feedback. Sign-in depends on the host; a local copy uses a simulated viewer ([self-hosting](docs/SELF_HOSTING.md)). Signed-in edits are stored in the app database, starting from sample
accounts labelled Account A onward.

**Public-safety posture:** synthetic account data only, source provenance for dashboard inputs, review-gated legal outputs, and no legal advice.

The adopted legal-AI product gates every output behind a named lawyer's review; this dashboard tracks adoption, not output, and surfaces expansion and renewal moves as signals for the account owner, never auto-actioned.

![Top of the Account Health page: navigation, framing questions, filters and the portfolio status strip](docs/demo.png)

*Screenshot of the running app (`pnpm build && pnpm start`), Account Health page (`/`), synthetic data.*

## Quick start

Needs Node.js 22 or later, pnpm 11 or later and, for `make check`, Python 3.11 or later.

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # health score, data layer, and saved-record persistence
```

Deterministic tests cover health scoring, adoption denominators, intervention states, the value verdict, expansion decisions, Adoption Cockpit analytics and data contracts.

`make dashboard-check` runs lint, tests and build; `make check` adds the contract, private-data boundary, feedback-loop and workshop-kit checks.

## Synthetic data statement

Records in `data/` and the database seed are synthetic. Sample accounts are labelled Account A onward. No personal data.
See [`data/README.md`](data/README.md).

## Documentation

See [CASE_STUDY.md](CASE_STUDY.md) for what the project demonstrates and its limits, and [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) for a ten-minute walk-through.

- [Docs index](docs/README.md): every guide
- [Overview](docs/overview.md): framing questions, adoption path, problem, target user, [what this proves](docs/overview.md#what-this-proves), a customer meeting, [limitations](docs/overview.md#limitations), stack
- [Features](docs/FEATURES.md): the [demo path](docs/FEATURES.md#demo-path), main features and their code
- [How it works](docs/how-it-works.md): health score, expansion readiness, renewal
- [Screenshots](docs/screenshots.md): blockers, feedback queue and account cards
- [Reviewer guide](docs/reviewer-guide.md): a five-minute path

## Licence

MIT, see [LICENSE](LICENSE).
