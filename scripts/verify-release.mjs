#!/usr/bin/env node

import { createHash, randomBytes } from 'node:crypto'
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TEMPLATE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST_NAME = 'release-manifest.json'
const MANIFEST_SCHEMA_VERSION = 2
const RELEASE_TAG = '2026-08-31'
const MAINTAINER_POLICY = 'do-not-replace'
const REPOSITORY_URL =
  'https://github.com/paulslife2017-hue/seoul-beauty-provider-price-dataset'
const RELEASE_URL = REPOSITORY_URL + '/releases/tag/' + RELEASE_TAG
const EXPECTED_FIELDS = Object.freeze([
  'provider_name',
  'category',
  'area',
  'service_name',
  'listed_price',
  'tax_status',
  'profile_url',
  'listing_record_updated',
  'scope_note'
])
const REQUIRED_NONEMPTY_FIELDS = Object.freeze([
  'provider_name',
  'service_name',
  'listed_price',
  'profile_url',
  'scope_note'
])
const TAX_STATUS_VALUES = Object.freeze(['included', 'excluded', 'unknown'])
const ARTIFACTS = Object.freeze([
  {
    format: 'csv',
    filename: 'current-seoul-beauty-prices.csv',
    relativePath: 'data/current-seoul-beauty-prices.csv',
    sourceUrl:
      'https://seoulbeautytrip.com/data/current-seoul-beauty-prices.csv',
    releaseAssetUrl:
      REPOSITORY_URL +
      '/releases/download/' +
      RELEASE_TAG +
      '/current-seoul-beauty-prices.csv',
    mediaType: 'text/csv'
  },
  {
    format: 'json',
    filename: 'current-seoul-beauty-prices.json',
    relativePath: 'data/current-seoul-beauty-prices.json',
    sourceUrl:
      'https://seoulbeautytrip.com/data/current-seoul-beauty-prices.json',
    releaseAssetUrl:
      REPOSITORY_URL +
      '/releases/download/' +
      RELEASE_TAG +
      '/current-seoul-beauty-prices.json',
    mediaType: 'application/json'
  }
])

function fail(message) {
  throw new Error(message)
}

function assert(condition, message) {
  if (!condition) fail(message)
}

function arraysEqual(left, right) {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  )
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function utcIso(date) {
  return date.toISOString()
}

function kstIso(date) {
  const shifted = new Date(date.getTime() + 9 * 60 * 60 * 1000)
  return shifted.toISOString().replace('Z', '+09:00')
}

function timestampPair(date) {
  return {
    utc: utcIso(date),
    kst: kstIso(date)
  }
}

function assertTimestampPair(label, utc, kst) {
  assert(typeof utc === 'string' && utc.endsWith('Z'), label + ' UTC is invalid.')
  assert(
    typeof kst === 'string' && kst.endsWith('+09:00'),
    label + ' KST is invalid.'
  )
  const parsedUtc = new Date(utc)
  const parsedKst = new Date(kst)
  assert(!Number.isNaN(parsedUtc.getTime()), label + ' UTC is not parseable.')
  assert(!Number.isNaN(parsedKst.getTime()), label + ' KST is not parseable.')
  assert(
    parsedUtc.getTime() === parsedKst.getTime(),
    label + ' UTC and KST values do not identify the same instant.'
  )
  assert(kstIso(parsedUtc) === kst, label + ' KST is not canonical.')
  return parsedUtc
}

function parseCsv(buffer) {
  let text = buffer.toString('utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)

  const rows = []
  let row = []
  let field = ''
  let quoted = false

  const finishRow = () => {
    row.push(field)
    rows.push(row)
    row = []
    field = ''
  }

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"' && field.length === 0) {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      finishRow()
    } else if (char === '\r') {
      if (text[index + 1] !== '\n') finishRow()
    } else {
      field += char
    }
  }

  assert(!quoted, 'CSV contains an unterminated quoted field.')
  if (field.length || row.length) finishRow()
  assert(rows.length >= 1, 'CSV is empty.')

  const header = rows.shift()
  assert(arraysEqual(header, EXPECTED_FIELDS), 'CSV header does not match the schema.')

  const records = rows.map((values, rowIndex) => {
    assert(
      values.length === EXPECTED_FIELDS.length,
      'CSV row ' + (rowIndex + 2) + ' has the wrong field count.'
    )
    return Object.fromEntries(
      EXPECTED_FIELDS.map((fieldName, fieldIndex) => [
        fieldName,
        values[fieldIndex]
      ])
    )
  })

  return { header, records }
}

function parseJson(buffer) {
  let value
  try {
    value = JSON.parse(buffer.toString('utf8'))
  } catch {
    fail('JSON artifact is not valid UTF-8 JSON.')
  }
  assert(Array.isArray(value), 'JSON artifact must contain an array.')
  return value
}

function validateRecord(record, format, index) {
  assert(
    record && typeof record === 'object' && !Array.isArray(record),
    format.toUpperCase() + ' record ' + (index + 1) + ' is not an object.'
  )
  const keys = Object.keys(record).sort()
  const expectedKeys = [...EXPECTED_FIELDS].sort()
  assert(
    arraysEqual(keys, expectedKeys),
    format.toUpperCase() + ' record ' + (index + 1) + ' has an invalid schema.'
  )

  for (const field of EXPECTED_FIELDS) {
    assert(
      typeof record[field] === 'string',
      format.toUpperCase() +
        ' record ' +
        (index + 1) +
        ' field ' +
        field +
        ' must be a string.'
    )
  }
  for (const field of REQUIRED_NONEMPTY_FIELDS) {
    assert(
      record[field].trim().length > 0,
      format.toUpperCase() +
        ' record ' +
        (index + 1) +
        ' field ' +
        field +
        ' must be nonempty.'
    )
  }
  assert(
    /\d/.test(record.listed_price),
    format.toUpperCase() +
      ' record ' +
      (index + 1) +
      ' listed_price must contain a digit.'
  )
  assert(
    TAX_STATUS_VALUES.includes(record.tax_status),
    format.toUpperCase() +
      ' record ' +
      (index + 1) +
      ' has an invalid tax_status.'
  )
  assert(
    !record.listing_record_updated ||
      /^\d{4}-\d{2}-\d{2}$/.test(record.listing_record_updated),
    format.toUpperCase() +
      ' record ' +
      (index + 1) +
      ' has an invalid listing_record_updated date.'
  )

  let profileUrl
  try {
    profileUrl = new URL(record.profile_url)
  } catch {
    fail(
      format.toUpperCase() +
        ' record ' +
        (index + 1) +
        ' has an invalid profile_url.'
    )
  }
  assert(
    profileUrl.origin === 'https://seoulbeautytrip.com' &&
      profileUrl.pathname.startsWith('/shop/') &&
      !profileUrl.search &&
      !profileUrl.hash,
    format.toUpperCase() +
      ' record ' +
      (index + 1) +
      ' profile_url is not canonical.'
  )
}

function normalizedValue(value, format) {
  let result = String(value).replace(/\r?\n/g, ' ').trim()
  if (format === 'csv' && /^'[=+\-@]/.test(result)) result = result.slice(1)
  return result
}

function normalizedRecord(record, format) {
  return JSON.stringify(
    EXPECTED_FIELDS.map((field) => normalizedValue(record[field], format))
  )
}

function analyzeBuffers(csvBuffer, jsonBuffer) {
  const parsedCsv = parseCsv(csvBuffer)
  const jsonRecords = parseJson(jsonBuffer)

  parsedCsv.records.forEach((record, index) => validateRecord(record, 'csv', index))
  jsonRecords.forEach((record, index) => validateRecord(record, 'json', index))
  assert(
    parsedCsv.records.length === jsonRecords.length,
    'CSV and JSON record counts differ.'
  )

  const csvNormalized = parsedCsv.records
    .map((record) => normalizedRecord(record, 'csv'))
    .sort()
  const jsonNormalized = jsonRecords
    .map((record) => normalizedRecord(record, 'json'))
    .sort()
  assert(
    arraysEqual(csvNormalized, jsonNormalized),
    'CSV and JSON normalized records differ.'
  )

  return {
    recordCount: jsonRecords.length,
    files: {
      csv: {
        buffer: csvBuffer,
        byteCount: csvBuffer.length,
        sha256: sha256(csvBuffer),
        recordCount: parsedCsv.records.length
      },
      json: {
        buffer: jsonBuffer,
        byteCount: jsonBuffer.length,
        sha256: sha256(jsonBuffer),
        recordCount: jsonRecords.length
      }
    }
  }
}

async function analyzeArtifacts(rootDir) {
  const [csvBuffer, jsonBuffer] = await Promise.all(
    ARTIFACTS.map((artifact) =>
      readFile(path.join(rootDir, artifact.relativePath))
    )
  )
  return analyzeBuffers(csvBuffer, jsonBuffer)
}

function createManifest(analysis, retrieval, validatedAt = new Date()) {
  const started = timestampPair(retrieval.startedAt)
  const completed = timestampPair(retrieval.completedAt)
  const validated = timestampPair(validatedAt)

  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    dataset: 'Seoul Beauty Provider Price Dataset 2026',
    release: {
      tag: RELEASE_TAG,
      repositoryUrl: REPOSITORY_URL,
      releaseUrl: RELEASE_URL,
      versioned: true,
      checksummed: true,
      maintainerPolicy: MAINTAINER_POLICY,
      platformEnforcedImmutable: false
    },
    retrieval: {
      startedAtUtc: started.utc,
      startedAtKst: started.kst,
      completedAtUtc: completed.utc,
      completedAtKst: completed.kst
    },
    recordCount: analysis.recordCount,
    schema: {
      fields: [...EXPECTED_FIELDS],
      requiredNonemptyFields: [...REQUIRED_NONEMPTY_FIELDS],
      taxStatusValues: [...TAX_STATUS_VALUES],
      listingRecordUpdatedFormat: 'empty or YYYY-MM-DD'
    },
    files: ARTIFACTS.map((artifact) => {
      const file = analysis.files[artifact.format]
      const retrievedAt =
        retrieval.files?.[artifact.format]?.retrievedAt || retrieval.completedAt
      const retrieved = timestampPair(retrievedAt)
      return {
        path: artifact.relativePath,
        mediaType: artifact.mediaType,
        sourceUrl: artifact.sourceUrl,
        releaseAssetUrl: artifact.releaseAssetUrl,
        retrievedAtUtc: retrieved.utc,
        retrievedAtKst: retrieved.kst,
        recordCount: file.recordCount,
        byteCount: file.byteCount,
        sha256: file.sha256
      }
    }),
    validation: {
      schemaValid: true,
      csvJsonNormalizedEquivalent: true,
      normalization:
        'Trim outer whitespace, replace embedded CR/LF with one space, and remove the CSV-only spreadsheet-formula safety apostrophe.',
      validatedAtUtc: validated.utc,
      validatedAtKst: validated.kst
    }
  }
}

function verifyManifestObject(manifest, analysis) {
  assert(
    manifest?.schemaVersion === MANIFEST_SCHEMA_VERSION,
    'Manifest schemaVersion must be ' + MANIFEST_SCHEMA_VERSION + '.'
  )
  assert(manifest?.release?.tag === RELEASE_TAG, 'Manifest release tag is wrong.')
  assert(
    manifest?.release?.repositoryUrl === REPOSITORY_URL,
    'Manifest repository URL is wrong.'
  )
  assert(
    manifest?.release?.releaseUrl === RELEASE_URL,
    'Manifest release URL is wrong.'
  )
  assert(
    manifest?.release?.versioned === true,
    'Manifest release versioned flag is not true.'
  )
  assert(
    manifest?.release?.checksummed === true,
    'Manifest release checksummed flag is not true.'
  )
  assert(
    manifest?.release?.maintainerPolicy === MAINTAINER_POLICY,
    'Manifest maintainer policy must be ' + MAINTAINER_POLICY + '.'
  )
  assert(
    manifest?.release?.platformEnforcedImmutable === false,
    'Manifest platformEnforcedImmutable flag must be false.'
  )
  assert(
    !Object.prototype.hasOwnProperty.call(manifest?.release || {}, 'immutable'),
    'Manifest release must not use the ambiguous immutable field.'
  )
  assert(
    manifest?.recordCount === analysis.recordCount,
    'Manifest record count does not match the artifacts.'
  )
  assert(
    arraysEqual(manifest?.schema?.fields || [], EXPECTED_FIELDS),
    'Manifest schema fields are wrong.'
  )
  assert(
    arraysEqual(
      manifest?.schema?.requiredNonemptyFields || [],
      REQUIRED_NONEMPTY_FIELDS
    ),
    'Manifest required fields are wrong.'
  )
  assert(
    arraysEqual(manifest?.schema?.taxStatusValues || [], TAX_STATUS_VALUES),
    'Manifest tax-status schema is wrong.'
  )

  const startedAt = assertTimestampPair(
    'retrieval start',
    manifest?.retrieval?.startedAtUtc,
    manifest?.retrieval?.startedAtKst
  )
  const completedAt = assertTimestampPair(
    'retrieval completion',
    manifest?.retrieval?.completedAtUtc,
    manifest?.retrieval?.completedAtKst
  )
  assert(
    startedAt.getTime() <= completedAt.getTime(),
    'Manifest retrieval completion precedes its start.'
  )
  assertTimestampPair(
    'validation',
    manifest?.validation?.validatedAtUtc,
    manifest?.validation?.validatedAtKst
  )
  assert(
    manifest?.validation?.schemaValid === true,
    'Manifest schema validation flag is not true.'
  )
  assert(
    manifest?.validation?.csvJsonNormalizedEquivalent === true,
    'Manifest equivalence validation flag is not true.'
  )

  assert(
    Array.isArray(manifest?.files) && manifest.files.length === ARTIFACTS.length,
    'Manifest file list is wrong.'
  )
  for (const artifact of ARTIFACTS) {
    const manifestFile = manifest.files.find(
      (entry) => entry.path === artifact.relativePath
    )
    assert(manifestFile, 'Manifest is missing ' + artifact.relativePath + '.')
    const actual = analysis.files[artifact.format]
    assert(
      manifestFile.mediaType === artifact.mediaType,
      'Manifest media type is wrong for ' + artifact.relativePath + '.'
    )
    assert(
      manifestFile.sourceUrl === artifact.sourceUrl,
      'Manifest source URL is wrong for ' + artifact.relativePath + '.'
    )
    assert(
      manifestFile.releaseAssetUrl === artifact.releaseAssetUrl,
      'Manifest release URL is wrong for ' + artifact.relativePath + '.'
    )
    assert(
      manifestFile.recordCount === actual.recordCount,
      'Manifest record count is wrong for ' + artifact.relativePath + '.'
    )
    assert(
      manifestFile.byteCount === actual.byteCount,
      'Manifest byte count is wrong for ' + artifact.relativePath + '.'
    )
    assert(
      manifestFile.sha256 === actual.sha256,
      'Manifest SHA-256 is wrong for ' + artifact.relativePath + '.'
    )
    assertTimestampPair(
      artifact.relativePath + ' retrieval',
      manifestFile.retrievedAtUtc,
      manifestFile.retrievedAtKst
    )
  }
}

async function verifyLocalRelease(rootDir = TEMPLATE_ROOT) {
  const analysis = await analyzeArtifacts(rootDir)
  const manifestPath = path.join(rootDir, MANIFEST_NAME)
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  verifyManifestObject(manifest, analysis)
  return { analysis, manifest }
}

async function pathExists(filePath) {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

function looksLikeHtml(buffer) {
  const prefix = buffer.subarray(0, 512).toString('utf8').toLowerCase()
  return prefix.includes('<!doctype html') || prefix.includes('<html')
}

async function fetchArtifact(artifact, url = artifact.sourceUrl, allowOctetStream = false) {
  const response = await fetch(url, {
    headers: { accept: artifact.mediaType },
    redirect: 'follow',
    signal: AbortSignal.timeout(30_000)
  })
  assert(
    response.status === 200,
    'Download failed with HTTP ' + response.status + ' for ' + artifact.filename + '.'
  )
  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  assert(
    contentType.startsWith(artifact.mediaType) ||
      (allowOctetStream &&
        contentType.startsWith('application/octet-stream')),
    'Unexpected content type for ' + artifact.filename + '.'
  )
  const buffer = Buffer.from(await response.arrayBuffer())
  assert(buffer.length > 0, artifact.filename + ' is empty.')
  assert(!looksLikeHtml(buffer), artifact.filename + ' appears to contain HTML.')
  return {
    buffer,
    retrievedAt: new Date()
  }
}

async function writeFreshFile(filePath, contents) {
  await writeFile(filePath, contents, { flag: 'wx' })
}

async function downloadAndCreateRelease(rootDir = TEMPLATE_ROOT) {
  const manifestPath = path.join(rootDir, MANIFEST_NAME)
  const targetPaths = ARTIFACTS.map((artifact) =>
    path.join(rootDir, artifact.relativePath)
  )
  for (const targetPath of [...targetPaths, manifestPath]) {
    assert(
      !(await pathExists(targetPath)),
      'Refusing to overwrite existing release artifact: ' +
        path.relative(rootDir, targetPath)
    )
  }

  const startedAt = new Date()
  const downloads = await Promise.all(
    ARTIFACTS.map((artifact) => fetchArtifact(artifact))
  )
  const completedAt = new Date()
  const analysis = analyzeBuffers(downloads[0].buffer, downloads[1].buffer)
  const retrieval = {
    startedAt,
    completedAt,
    files: Object.fromEntries(
      ARTIFACTS.map((artifact, index) => [
        artifact.format,
        { retrievedAt: downloads[index].retrievedAt }
      ])
    )
  }
  const manifest = createManifest(analysis, retrieval)
  verifyManifestObject(manifest, analysis)

  await mkdir(path.join(rootDir, 'data'), { recursive: true })
  const suffix = '.part-' + randomBytes(6).toString('hex')
  const temporaryPaths = targetPaths.map((targetPath) => targetPath + suffix)
  const temporaryManifest = manifestPath + suffix

  try {
    await Promise.all(
      temporaryPaths.map((temporaryPath, index) =>
        writeFreshFile(temporaryPath, downloads[index].buffer)
      )
    )
    await writeFreshFile(
      temporaryManifest,
      JSON.stringify(manifest, null, 2) + '\n'
    )
    for (let index = 0; index < targetPaths.length; index += 1) {
      await rename(temporaryPaths[index], targetPaths[index])
    }
    await rename(temporaryManifest, manifestPath)
  } finally {
    await Promise.all(
      [...temporaryPaths, temporaryManifest].map((temporaryPath) =>
        rm(temporaryPath, { force: true }).catch(() => {})
      )
    )
  }

  await verifyLocalRelease(rootDir)
  return analysis
}

async function createManifestForExistingFiles(retrievedAt, rootDir = TEMPLATE_ROOT) {
  assert(
    retrievedAt instanceof Date && !Number.isNaN(retrievedAt.getTime()),
    '--retrieved-at must be a valid UTC ISO-8601 timestamp.'
  )
  const manifestPath = path.join(rootDir, MANIFEST_NAME)
  assert(
    !(await pathExists(manifestPath)),
    'Refusing to overwrite existing ' + MANIFEST_NAME + '.'
  )
  const analysis = await analyzeArtifacts(rootDir)
  const manifest = createManifest(analysis, {
    startedAt: retrievedAt,
    completedAt: retrievedAt
  })
  verifyManifestObject(manifest, analysis)
  await writeFreshFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  await verifyLocalRelease(rootDir)
  return analysis
}

async function verifyReleaseAssets(rootDir = TEMPLATE_ROOT) {
  const { manifest } = await verifyLocalRelease(rootDir)
  await Promise.all(
    ARTIFACTS.map(async (artifact) => {
      // GitHub release downloads use application/octet-stream even when
      // the release API records a more specific asset media type.
      const remote = await fetchArtifact(
        artifact,
        artifact.releaseAssetUrl,
        true
      )
      const expected = manifest.files.find(
        (entry) => entry.path === artifact.relativePath
      )
      assert(
        remote.buffer.length === expected.byteCount,
        'Release asset byte count differs for ' + artifact.filename + '.'
      )
      assert(
        sha256(remote.buffer) === expected.sha256,
        'Release asset SHA-256 differs for ' + artifact.filename + '.'
      )
    })
  )
}

function csvCell(value) {
  let text = String(value).replace(/\r?\n/g, ' ').trim()
  if (/^[=+\-@]/.test(text)) text = "'" + text
  return '"' + text.replace(/"/g, '""') + '"'
}

function serializeCsv(records) {
  const rows = [
    EXPECTED_FIELDS,
    ...records.map((record) => EXPECTED_FIELDS.map((field) => record[field]))
  ]
  return (
    '\uFEFF' +
    rows.map((row) => row.map(csvCell).join(',')).join('\r\n') +
    '\r\n'
  )
}

async function selfTest() {
  const rootDir = await mkdtemp(path.join(tmpdir(), 'sbt-release-test-'))
  try {
    await mkdir(path.join(rootDir, 'data'), { recursive: true })
    const records = [
      {
        provider_name: 'Alpha, Clinic',
        category: 'clinic',
        area: 'Gangnam',
        service_name: '+Vitamin\nInfusion',
        listed_price: 'KRW 100,000',
        tax_status: 'unknown',
        profile_url: 'https://seoulbeautytrip.com/shop/alpha-clinic',
        listing_record_updated: '2026-08-31',
        scope_note: 'Fixture "one"'
      },
      {
        provider_name: 'Beta Spa',
        category: 'headspa',
        area: 'Hongdae',
        service_name: 'Scalp care',
        listed_price: 'KRW 80,000',
        tax_status: 'included',
        profile_url: 'https://seoulbeautytrip.com/shop/beta-spa',
        listing_record_updated: '2026-08-30',
        scope_note: 'Fixture two'
      }
    ]
    const csvBuffer = Buffer.from(serializeCsv(records), 'utf8')
    const jsonBuffer = Buffer.from(JSON.stringify(records, null, 2) + '\n', 'utf8')
    await writeFile(
      path.join(rootDir, ARTIFACTS[0].relativePath),
      csvBuffer
    )
    await writeFile(
      path.join(rootDir, ARTIFACTS[1].relativePath),
      jsonBuffer
    )
    const analysis = analyzeBuffers(csvBuffer, jsonBuffer)
    const retrievedAt = new Date('2026-08-31T03:04:05.678Z')
    const manifest = createManifest(
      analysis,
      { startedAt: retrievedAt, completedAt: retrievedAt },
      retrievedAt
    )
    await writeFile(
      path.join(rootDir, MANIFEST_NAME),
      JSON.stringify(manifest, null, 2) + '\n'
    )
    await verifyLocalRelease(rootDir)

    const corrupted = structuredClone(manifest)
    corrupted.files[0].sha256 = '0'.repeat(64)
    let rejectedCorruption = false
    try {
      verifyManifestObject(corrupted, analysis)
    } catch {
      rejectedCorruption = true
    }
    assert(rejectedCorruption, 'Self-test did not reject a corrupt manifest.')
  } finally {
    await rm(rootDir, { recursive: true, force: true })
  }
}

function optionValue(args, option) {
  const index = args.indexOf(option)
  if (index === -1) return null
  assert(args[index + 1], option + ' requires a value.')
  return args[index + 1]
}

function printHelp() {
  console.log(
    [
      'Usage:',
      '  node scripts/verify-release.mjs --download',
      '  node scripts/verify-release.mjs --write-manifest --retrieved-at <UTC-ISO-8601>',
      '  node scripts/verify-release.mjs --verify',
      '  node scripts/verify-release.mjs --verify-assets',
      '  node scripts/verify-release.mjs --self-test',
      '',
      '--download retrieves both live files in one concurrent session, validates',
      'them, writes data/ plus release-manifest.json, and refuses overwrites.',
      '--verify is the default when no option is supplied.'
    ].join('\n')
  )
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help')) {
    printHelp()
    return
  }

  const modes = [
    '--download',
    '--write-manifest',
    '--verify',
    '--verify-assets',
    '--self-test'
  ].filter((mode) => args.includes(mode))
  assert(modes.length <= 1, 'Choose exactly one operation.')
  const mode = modes[0] || '--verify'
  const allowed = new Set([
    mode,
    '--retrieved-at',
    optionValue(args, '--retrieved-at')
  ])
  const unknown = args.find((arg) => !allowed.has(arg))
  assert(!unknown, 'Unknown option: ' + unknown)

  if (mode === '--download') {
    const analysis = await downloadAndCreateRelease()
    console.log(
      '[release] Downloaded, generated, and verified ' +
        analysis.recordCount +
        ' records.'
    )
  } else if (mode === '--write-manifest') {
    const value = optionValue(args, '--retrieved-at')
    assert(value, '--write-manifest requires --retrieved-at.')
    const analysis = await createManifestForExistingFiles(new Date(value))
    console.log(
      '[release] Generated and verified the manifest for ' +
        analysis.recordCount +
        ' records.'
    )
  } else if (mode === '--verify-assets') {
    await verifyReleaseAssets()
    console.log('[release] Local files, manifest, and release assets verified.')
  } else if (mode === '--self-test') {
    await selfTest()
    console.log('[release] Self-test passed.')
  } else {
    const { analysis } = await verifyLocalRelease()
    console.log(
      '[release] Verified manifest, schema, checksums, and normalized equality for ' +
        analysis.recordCount +
        ' records.'
    )
  }
}

main().catch((error) => {
  console.error(
    '[release] ' + (error instanceof Error ? error.message : 'Unexpected failure.')
  )
  process.exitCode = 1
})
