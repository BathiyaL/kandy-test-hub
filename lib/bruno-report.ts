export type JsonRecord = Record<string, unknown>

export interface BrunoRequest {
  method?: string
  url?: string
  headers?: unknown
  data?: unknown
}

export interface BrunoResponse {
  status?: number | string
  statusText?: string
  headers?: unknown
  data?: unknown
  url?: string
  responseTime?: number
}

export interface BrunoAssertion {
  lhs?: string
  operator?: string
  rhs?: unknown
  status?: string
  error?: string | null
}

export interface BrunoTestResult {
  description?: string
  status?: string
  error?: string | null
}

export interface BrunoRequestResult {
  test?: { filename?: string }
  request?: BrunoRequest
  response?: BrunoResponse
  error?: unknown
  status?: string
  assertionResults?: BrunoAssertion[]
  testResults?: BrunoTestResult[]
  runDuration?: number
  name?: string
  path?: string
  iterationIndex?: number
}

export interface BrunoIterationSummary {
  totalRequests?: number
  passedRequests?: number
  failedRequests?: number
  errorRequests?: number
  totalTests?: number
  passedTests?: number
  failedTests?: number
  totalAssertions?: number
  passedAssertions?: number
  failedAssertions?: number
}

export interface BrunoIteration {
  iterationIndex: number
  summary?: BrunoIterationSummary
  results: BrunoRequestResult[]
}

export interface BrunoReportMetadata {
  testRunId?: number | string
  name?: string | null
  systemUnderTest?: string | null
  buildVersion?: string | null
  executedAt?: string | null
  source?: string | null
  executedUser?: string | null
  executionStatus?: string | null
  duration?: number | null
}

export interface BrunoReport {
  metadata: BrunoReportMetadata
  iterations: BrunoIteration[]
}

export function parseBrunoReport(input: unknown): BrunoReport {
  const envelope = unwrapEnvelope(input)
  const parsed = parseJsonString(envelope)
  const reportPayload = isRecord(parsed) && "report" in parsed
    ? parseJsonString(parsed.report)
    : parsed
  const iterations = Array.isArray(reportPayload)
    ? reportPayload.filter(isIteration).map(normalizeIteration)
    : isIteration(reportPayload)
      ? [normalizeIteration(reportPayload)]
      : isRecord(reportPayload) && Array.isArray(reportPayload.iterations)
        ? reportPayload.iterations.filter(isIteration).map(normalizeIteration)
        : []

  const isEmptyReport = (Array.isArray(reportPayload) && reportPayload.length === 0) ||
    (isRecord(reportPayload) && Array.isArray(reportPayload.iterations) && reportPayload.iterations.length === 0)
  if (iterations.length === 0 && !isEmptyReport) {
    throw new Error("This response does not contain a supported Bruno report.")
  }

  return {
    metadata: isRecord(envelope) ? pickMetadata(envelope) : {},
    iterations,
  }
}

function unwrapEnvelope(input: unknown): unknown {
  let value = parseJsonString(input)
  for (let depth = 0; depth < 4 && isRecord(value); depth++) {
    if (typeof value.rawJsonResult === "string") {
      const metadata = { ...value }
      delete metadata.rawJsonResult
      const raw = parseJsonString(value.rawJsonResult)
      if (isSupportedReport(raw)) return { ...metadata, report: raw }
    }
    if (isSupportedReport(value)) return value
    const nestedKey = ["report", "data", "result"].find((key) => isRecord(value) && key in value)
    if (!nestedKey || !isRecord(value)) break
    const nested = value[nestedKey]
    if (isSupportedReport(nested)) return { ...value, report: nested }
    value = nested
  }
  if (isRecord(value) && "report" in value) return value
  return value
}

function parseJsonString(value: unknown): unknown {
  if (typeof value !== "string") return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    throw new Error("The Bruno report contains invalid JSON.")
  }
}

function isSupportedReport(value: unknown): boolean {
  return (Array.isArray(value) && value.some(isIteration)) || isIteration(value) ||
    (isRecord(value) && Array.isArray(value.iterations) && value.iterations.some(isIteration))
}

function isIteration(value: unknown): value is JsonRecord {
  return isRecord(value) && Array.isArray(value.results)
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function normalizeIteration(value: JsonRecord): BrunoIteration {
  const results = Array.isArray(value.results)
    ? value.results.filter(isRecord).map((item) => item as BrunoRequestResult)
    : []
  const index = typeof value.iterationIndex === "number" ? value.iterationIndex : 0
  return {
    iterationIndex: index,
    summary: isRecord(value.summary) ? value.summary as BrunoIterationSummary : undefined,
    results,
  }
}

function pickMetadata(value: JsonRecord): BrunoReportMetadata {
  const reportValue = isRecord(value.report) ? value.report : value
  return {
    testRunId: primitive(reportValue.testRunId),
    name: nullableString(reportValue.name),
    systemUnderTest: nullableString(reportValue.systemUnderTest),
    buildVersion: nullableString(reportValue.buildVersion),
    executedAt: nullableString(reportValue.executedAt),
    source: nullableString(reportValue.source),
    executedUser: nullableString(reportValue.executedUser),
    executionStatus: nullableString(reportValue.executionStatus ?? reportValue.status),
    duration: typeof reportValue.duration === "number" ? reportValue.duration : null,
  }
}

function primitive(value: unknown): string | number | undefined {
  return typeof value === "string" || typeof value === "number" ? value : undefined
}

function nullableString(value: unknown): string | null | undefined {
  return typeof value === "string" || value === null ? value : undefined
}

export function statusIsPass(status: unknown): boolean {
  return typeof status === "string" && status.toLowerCase() === "pass"
}

export function statusIsFail(status: unknown): boolean {
  return typeof status === "string" && ["fail", "error", "failed"].includes(status.toLowerCase())
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—"
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`
  if (seconds < 60) return `${seconds.toFixed(2)} s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${Math.round(seconds % 60)}s`
}

export function getCollectionFolder(result: BrunoRequestResult): string {
  const path = result.path || result.test?.filename || result.name || "Uncategorized"
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.length > 1 ? parts.slice(0, -1).join(" / ") : "Uncategorized"
}

export function getRequestName(result: BrunoRequestResult): string {
  return result.name || result.path?.split(/[\\/]/).filter(Boolean).pop() || result.test?.filename || "Unnamed request"
}