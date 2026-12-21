# Contributing to A2E Flow

Thanks for your interest in improving A2E Flow. Bug reports, documentation fixes, tests, accessibility improvements, and focused feature contributions are welcome.

## Before you start

1. Check existing issues and pull requests for related work.
2. For substantial changes, open an issue first to discuss scope and design.
3. Keep pull requests focused; avoid bundling unrelated refactors.
4. Never include API tokens, credentials, private user data, or production secrets in commits, screenshots, logs, or test fixtures.

## Development setup

```bash
git clone https://github.com/jdsdevofficial-spec/JDS-A2EFLOW.git
cd JDS-A2EFLOW
npm ci
npm run dev
```

Open http://localhost:5173.

Self-hosting can run without Supabase configuration in local-only mode. Real model generation requires credentials from a supported provider; do not use personal or production credentials in tests.

## Before opening a pull request

Run the checks relevant to your change:

```bash
npx tsc --noEmit
npm test
npm run build
```

Include or update tests when changing behavior. If a check cannot be run, explain why in the pull request.

## Pull request expectations

- Describe the user-facing problem and proposed solution.
- Link related issues.
- List important files or areas changed.
- Include screenshots or a short recording for UI changes.
- Document new environment variables, migrations, provider assumptions, or setup steps.
- Call out known limitations and follow-up work.
- Confirm that no secrets or generated personal data were committed.

## Architecture guidance

- Prefer existing shared abstractions over duplicating workflow behavior.
- Keep provider-specific behavior behind existing provider/model integration boundaries.
- Treat workflow serialization and backward compatibility carefully.
- Keep Director Studio / Previz integrations with the canvas explicit; do not remove shared canvas behavior as part of an isolated feature change.
- The public repository is the contribution target; development-only changes should be reviewed before being ported.

## Reporting issues

Use the GitHub issue templates for reproducible bugs and feature proposals. For security-sensitive reports, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
