# Seoul Beauty Provider Price Dataset 2026

This repository publishes versioned snapshots of Seoul Beauty Trip's public provider-listed price dataset. It is designed for research, citation, audit, and reproducible release management—not as a backlink-only landing page.

The `2026-08-31` release is published as a dated, versioned snapshot. It contains 829 provider-listed service-price records in matching CSV and JSON files. The release manifest records retrieval times, byte counts, validation status, and SHA-256 checksums; the GitHub release publishes the two data files and the same manifest as downloadable assets. GitHub reports that platform-enforced immutability is disabled for this release (`platformEnforcedImmutable: false`). Maintainers follow a `do-not-replace` policy: corrections are published under a new tag, and consumers should verify the manifest checksums.

## About the source directory

[Seoul Beauty Trip](https://seoulbeautytrip.com/) is an English provider directory and booking-enquiry coordination service for international visitors comparing beauty, wellness, dental, and Korean medicine providers in Seoul. The site publishes current provider profiles, provider-listed price menus where supplied, comparison guides, and an English enquiry route.

The directory is not a clinic or medical authority. A published price is not a final quote, and a listing does not establish treatment suitability, medical quality, or current availability. Those points must be confirmed with the provider.

## Canonical resources

- Methodology and research page: https://seoulbeautytrip.com/research/seoul-beauty-provider-price-dataset-2026
- Current CSV: https://seoulbeautytrip.com/data/current-seoul-beauty-prices.csv
- Current JSON: https://seoulbeautytrip.com/data/current-seoul-beauty-prices.json
- Current provider directory: https://seoulbeautytrip.com/data/current-seoul-beauty-providers.csv
- Editorial and corrections policy: https://seoulbeautytrip.com/about/editorial-policy

The live CSV and JSON are current distributions and may change as published provider records change. Each GitHub release is a dated, versioned snapshot with its own checksums and retrieval timestamps in `release-manifest.json`.

## Current methodology version

| Field | Value |
| --- | --- |
| Methodology/review date | 2026-08-31 |
| Initial release tag | `2026-08-31` |
| Coverage | Service-price rows from currently active Seoul Beauty Trip provider profiles that meet the inclusion rule below |
| Unit of observation | One published service-price item for one provider profile |
| Price representation | Provider-listed text, preserved without currency conversion, averaging, estimation, or normalization |

The files for the initial release were retrieved on 2026-08-31 KST and documented in the manifest before publication. Do not label a later download as the `2026-08-31` snapshot. Use the actual retrieval date (and a sequence suffix if more than one release is created on the same date).

## Inclusion method

The current export process:

1. Selects provider records where `active=true` and `slug` is nonempty.
2. Reads each selected provider's `service_prices` items.
3. Emits an item only when its service name is nonempty and its stored listed-price text contains at least one digit.
4. Preserves the listed-price text rather than calculating an average, estimate, standardized package, or currency conversion.
5. Emits `tax_status` only as `included` or `excluded` when that status is stored; otherwise it emits `unknown`.
6. Sets `listing_record_updated` from the provider record's `updated_at`, falling back to `created_at`.

`listing_record_updated` is a database record date. It is explicitly **not** a claim that the price was independently verified on that date.

## Record schema

Every record has these nine fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `provider_name` | string | Published provider display name. It may differ from a legal Korean institution name. |
| `category` | string | Category stored on the published provider record. |
| `area` | string | Published area label used for the provider. |
| `service_name` | string | Nonempty service/menu name from the provider record. |
| `listed_price` | string | Stored provider-listed price text containing at least one digit; formatting is preserved. |
| `tax_status` | enum string | `included`, `excluded`, or `unknown`. Unknown must not be interpreted as either included or excluded. |
| `profile_url` | URL string | Canonical Seoul Beauty Trip provider-profile URL. |
| `listing_record_updated` | date string | `updated_at` fallback `created_at`; a record date, not a price-verification date. |
| `scope_note` | string | Row-level scope/limitation note supplied by the export. |

The CSV and JSON represent the same scoped record type. Validate cross-format record counts before publishing a snapshot.

## What this dataset can support

- Auditing how current provider profiles express service names, listed prices, and tax status.
- Building reproducible descriptive tables while preserving the underlying price strings.
- Linking a cited row back to the corresponding canonical provider profile.
- Identifying records that need a source or correction review.
- Researching coverage and data-quality gaps without turning directory order into a quality ranking.

## What it cannot establish

The dataset does not establish:

- a live quote, final payment amount, availability, package inclusion, or price-verification date;
- medical quality, safety, practitioner skill, treatment suitability, accreditation, or outcome;
- a representative market average, minimum, median, range, or consumer price index;
- comparable quantities across differently named packages, devices, products, areas, sessions, or providers;
- tax inclusion where `tax_status` is `unknown`;
- that an English provider name is the exact legal name in Medical Korea's registration system;
- that a listed service is appropriate for any individual.

Prices and services can change. Confirm the exact branch, service, quantity/area, products or devices, tax, consultation, add-ons, deposit, cancellation terms, and final written quote directly with the provider.

## Reproducible release workflow

Generate a new release from one concurrent retrieval session:

```bash
node scripts/verify-release.mjs --download
```

The command refuses to overwrite an existing artifact. It downloads both live distributions into `data/`, verifies response types and schemas, compares every normalized CSV and JSON record, and writes `release-manifest.json` with UTC/KST retrieval times, record counts, byte counts, and SHA-256 checksums.

If an authorized maintainer already downloaded the two files into `data/`, use their actual UTC retrieval instant:

```bash
node scripts/verify-release.mjs --write-manifest --retrieved-at 2026-08-30T17:00:00.000Z
```

Before committing, run `node scripts/verify-release.mjs --verify`. After the GitHub release assets are uploaded, run `node scripts/verify-release.mjs --verify-assets`; it downloads each release asset and compares its byte count and checksum to the manifest. Also spot-check the canonical profile URLs and current provider pages. Never fabricate a checksum, source-verification date, retrieval time, or row count.

## Repository release layout

```text
data/
  current-seoul-beauty-prices.csv
  current-seoul-beauty-prices.json
release-manifest.json
README.md
CITATION.cff
dataset-metadata.json
LICENSE-NOTICE.md
```

Each release note should state:

- snapshot/retrieval date and time;
- methodology version;
- CSV and JSON record counts;
- checksums;
- schema changes since the previous release;
- known data-quality exceptions;
- corrections made after the prior snapshot;
- canonical live distribution and research-page URLs.

## Citation

Use `CITATION.cff` for the dataset-level citation. A citation should include the release version/retrieval date and the canonical research page. Verify the observed record count and checksums in that release's manifest. When citing an individual row, also name the provider and service and include the canonical `profile_url` plus the date accessed.

Suggested prose:

> Seoul Beauty Trip, *Seoul Beauty Provider Price Dataset 2026*, snapshot [YYYY-MM-DD], accessed [YYYY-MM-DD], https://seoulbeautytrip.com/research/seoul-beauty-provider-price-dataset-2026.

If analysis relies on a provider's price, recheck the current provider page and describe it as a provider-listed price, not a verified final price.

## Corrections and versioning

Report a suspected error through https://seoulbeautytrip.com/contact with:

- the snapshot/retrieval date;
- provider and service name;
- affected field and current value;
- canonical profile URL;
- provider-owned or official source supporting the correction.

Under the maintainer `do-not-replace` policy, do not replace assets on an existing release. Correct the live record through the documented editorial process, then create a new dated release and describe the change.

## Reuse status

No separate open-data license has been granted for this repository. Read `LICENSE-NOTICE.md` before copying, redistributing, or creating a public mirror. Citation and linking do not themselves grant permission to reproduce the dataset.

## Published release verification

The initial release passed these checks before publication:

- `data/current-seoul-beauty-prices.csv` and `.json` were retrieved in the same 2026-08-31 KST session.
- Both formats contain 829 normalized records and were verified as equivalent.
- `release-manifest.json` records retrieval times, record counts, byte counts, validation status, and SHA-256 checksums.
- `CITATION.cff` and `dataset-metadata.json` identify the repository, versioned release, canonical methodology page, and checksummed release assets.
- The public release tag is `2026-08-31`, with CSV, JSON, and manifest assets.
- `LICENSE-NOTICE.md` remains present; no open license is asserted without explicit authorization.

Run `node scripts/verify-release.mjs --verify` for the checked-in files and `node scripts/verify-release.mjs --verify-assets` for the versioned, checksummed GitHub release assets.
