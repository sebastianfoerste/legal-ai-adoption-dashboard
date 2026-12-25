# Security

This is a demonstration app built on synthetic data. The repository holds no real or
personal data.

- The sample data under `data/` and the database seed in `migrations/` are fabricated. See
  `data/README.md`.
- The app has no sign-in of its own. It verifies a signed identity header that a gate in front
  of it must add. Without that gate a local copy runs as a simulated viewer, which must not be
  exposed: every visitor would share one viewer and one set of records. See
  [self-hosting and sign-in](docs/SELF_HOSTING.md).
- What a viewer saves in the tracker is stored in a database: Postgres when `DATABASE_URL` is
  set, otherwise a local PGlite database.
- No secrets, API keys, or credentials are required to run, build, or test the app locally. A
  hosted copy with sign-in needs `DATABASE_URL`, which is a secret and is never committed.
- At runtime the server makes two kinds of network request, both only when configured: to the
  Postgres database, and to the identity issuer for the keys that verify a token. The browser
  loads nothing from another host.

If you find a security issue in the code (for example, a dependency advisory), open an
issue on the repository. Because the repository holds no real data, there is no
sensitive-disclosure path to follow.
