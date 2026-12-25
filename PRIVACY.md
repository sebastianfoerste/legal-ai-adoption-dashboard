# Privacy

The repository and its sample data contain no personal data and no client data.

- Every account, practice group, blocker, and feedback item in `data/` is synthetic and
  invented for demonstration. No real firm, in-house team, or individual is represented.
- Personas are aggregate seat counts, not people.
- A local copy runs as an invented, simulated viewer. What is saved in the tracker stays in a
  local database and is sent nowhere, unless `DATABASE_URL` points to another server.
- On a copy with sign-in, the app reads the viewer from the identity token. It shows the
  display name and stores the viewer id as the key of that viewer's tracker records. It neither
  shows nor stores the email address in the token. The records stay in the database of whoever
  runs the copy.
- The tracker has free-text fields. Enter synthetic data only, on a hosted copy too. See
  [self-hosting and sign-in](docs/SELF_HOSTING.md).

The dashboard is designed around the principle that legal AI sits behind a human-review
gate: it tracks adoption of a reviewed product and never stands in for legal advice.
