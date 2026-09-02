# Changelog

Every published entry identifies a dated, versioned GitHub release. Maintainers
do not replace assets on an existing release; corrections receive a new tag.
GitHub does not platform-enforce immutability for the `2026-08-31` release, so
consumers should verify the counts, byte sizes, retrieval times, and SHA-256
checksums in that release's `release-manifest.json`.

## [2026-08-31]

Initial public snapshot of the Seoul Beauty Provider Price Dataset 2026.

- Added the CSV and JSON distributions generated from the same retrieval session.
- Added machine-verifiable schema, checksum, byte-count, record-count, and
  CSV/JSON normalized-equivalence metadata.
- Manifest schema version 2 describes the release as versioned and checksummed,
  records the maintainer `do-not-replace` policy, and sets
  `platformEnforcedImmutable` to `false`.
- Documented that prices are provider-listed text, not verified final quotes,
  estimates, averages, or currency conversions.

[2026-08-31]: https://github.com/paulslife2017-hue/seoul-beauty-provider-price-dataset/releases/tag/2026-08-31
