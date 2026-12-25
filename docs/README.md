# Documentation index

Every guide in `docs/` and the main project files. The [README](../README.md) covers what the dashboard is, the public-safety posture and the quick start; the [overview](overview.md) has the longer introduction.

## Start here

- [docs/overview.md](overview.md): the longer introduction, the framing questions, the pilot-to-adoption path, the problem, the target user, what this proves, the synthetic data statement, how a Legal Engineer would use this in a customer meeting, limitations and the stack
- [docs/DEMO_GUIDE.md](DEMO_GUIDE.md): a ten-minute walk-through of both scenarios, and a six-minute evidence-loop demonstration
- [docs/reviewer-guide.md](reviewer-guide.md): a five-minute path for a non-technical reviewer
- [docs/screenshots.md](screenshots.md): Account Health, Adoption Blockers and Product Feedback Queue
- [CASE_STUDY.md](../CASE_STUDY.md): what the project demonstrates and its limits

## How it works

- [docs/FEATURES.md](FEATURES.md): the demo path, the main pages and the implementation behind the main features
- [docs/how-it-works.md](how-it-works.md): how the scores and recommendations work: adoption health, expansion readiness and the renewal decision aid
- [docs/MEASUREMENT_DICTIONARY.md](MEASUREMENT_DICTIONARY.md): every measure with its definition, denominator and what counts as missing
- [docs/customer-workflow.md](customer-workflow.md): how the dashboard is used across the life of an account, from onboarding to renewal
- [docs/SELF_HOSTING.md](SELF_HOSTING.md): what sign-in depends on, and how to run and view the dashboard yourself
- [docs/API.md](API.md): the report route and the TypeScript report contracts
- [docs/COLLABORATION_PROGRAMME.md](COLLABORATION_PROGRAMME.md): the review-workspace programme and its synthetic telemetry contract
- [docs/TELEMETRY_IMPORT.md](TELEMETRY_IMPORT.md): the offline import of a usage-log CSV into the event contract, with the column mapping
- [docs/CONSOLIDATION.md](CONSOLIDATION.md): the boundaries between the dashboard, the workshop kit and the shared event contract

## Evidence loop and product feedback

- [docs/EVIDENCE_LOOP.md](EVIDENCE_LOOP.md): how a research question, an observation, a product change and a follow-up are recorded, and where the public and private boundary runs
- [docs/evidence-backlog.md](evidence-backlog.md): the evidence-linked backlog, generated from `data/evidence-loop.json`
- [docs/product-feedback-notes.md](product-feedback-notes.md): three synthetic feedback items rewritten as product requirements
- [docs/CASE_STUDY_TEMPLATE.md](CASE_STUDY_TEMPLATE.md): a template for a case study from approved records
- [docs/BASELINE.md](BASELINE.md): the baseline before the evidence-loop work and the extension that connects its components

## Competitive research and decisions

- [docs/research/2026-10-competitive-landscape.md](research/2026-10-competitive-landscape.md): method, searches, products, context and the sources that were not reachable
- [docs/research/feature-matrix.csv](research/feature-matrix.csv): one row per researched product across fourteen capability areas
- [docs/research/design-teardown.md](research/design-teardown.md): patterns from eight products and a decision per dashboard surface
- [docs/research/adaptation-plan.md](research/adaptation-plan.md): baseline, scores, anti-patterns, positioning, specs and the decisions left to the owner
- [docs/adr/README.md](adr/README.md): architecture decision records for charts, navigation, dark mode, exports and saved views
- [CHANGELOG.md](../CHANGELOG.md): what changed and when

## Project files

- [data/README.md](../data/README.md): the synthetic data statement and the engagement and evidence-loop data files
- [product-feedback-loop/README.md](../product-feedback-loop/README.md): from synthetic interviews to a scored backlog and a customer memo
- [workshop-kit/README.md](../workshop-kit/README.md): enablement materials for a legal-AI rollout, with [workshop-kit/CONTRIBUTING.md](../workshop-kit/CONTRIBUTING.md)
- [CONTRIBUTING.md](../CONTRIBUTING.md) and the [code of conduct](../CODE_OF_CONDUCT.md): set-up, checks and what a pull request needs
- [PRIVACY.md](../PRIVACY.md), [SECURITY.md](../SECURITY.md) and the [MIT licence](../LICENSE)
