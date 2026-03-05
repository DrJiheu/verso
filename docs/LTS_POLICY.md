# LTS Maintenance Policy

Date: February 11, 2026

This policy starts at `v1.0.0`.

## Support Windows

- `Current`: latest minor in the current major line.
- `LTS`: one designated minor branch in the current major line.

For major `v1`:

- `Current`: latest `1.x`.
- `LTS`: latest patch on `1.0.x` until the first `1.2.0` release, then latest patch on `1.1.x`.

## Patch Eligibility

LTS patch releases are limited to:

- security fixes
- data corruption fixes
- crash/fatal runtime fixes
- critical rendering correctness regressions

No new features are added to LTS patch releases.

## Browser/Platform Policy

- LTS supports the CI browser matrix tracked in `.github/workflows/ci.yml`.
- Regression suites (`visual`, `picking`, `export`) must remain green or explicitly waived in release notes.

## Deprecation and EOL

- Deprecated APIs remain available per semver policy in `docs/SEMVER_AND_MIGRATION.md`.
- LTS EOL is announced at least one minor release in advance.

## Release Discipline

Each LTS patch must include:

1. changelog entries scoped to bugfix/security items
2. updated migration notes when behavior changes
3. successful `npm run release:check`
