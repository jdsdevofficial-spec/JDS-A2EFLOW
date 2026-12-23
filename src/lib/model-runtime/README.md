# Model runtime boundary

This directory is the reserved home for the future pure model-runtime package.

The current production implementation remains in the protected legacy paths listed in
`/docs/model-runtime-core.md`. Do not duplicate runtime logic here or move files into this
directory without a dedicated extraction PR and parity tests.

The first extraction should introduce stable types and interfaces, then migrate one
dependency group at a time while preserving existing import paths as compatibility
re-exports. React components and canvas presentation must remain outside this package.
