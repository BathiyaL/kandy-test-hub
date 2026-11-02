import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import type { TestRunSummary } from "@/lib/test-data"

const API_BASE_URL =
  process.env.TEST_RUNS_API_BASE_URL ?? "http://localhost:8080"
const UPSTREAM_TIMEOUT_MS = 10_000

const ENDPOINTS = {
  testRuns: "api/v1/test-runs",
  uploadRaw: "api/v1/test-runs/upload-raw",
} as const

function getUpstreamUrl(endpoint: string) {
  return new URL(endpoint, `${API_BASE_URL.replace(/\/+$/, "")}/`)
}

function getAuthorization(request: Request) {
  return (
    request.headers.get("authorization") ??
    (process.env.TEST_RUNS_USERNAME && process.env.TEST_RUNS_PASSWORD
      ? `Basic ${Buffer.from(
          `${process.env.TEST_RUNS_USERNAME}:${process.env.TEST_RUNS_PASSWORD}`,
        ).toString("base64")}`
      : undefined)
  )
}

function isUpstreamTimeout(error: unknown) {
  return error instanceof Error && error.name === "TimeoutError"
}

function logUpstreamFailure({
  requestId,
  durationMs,
  method,
  endpoint,
  url,
  status,
  statusText,
  responseBody,
  error,
}: {
  requestId: string
  durationMs: number
  method: string
  endpoint: string
  url?: string
  status?: number
  statusText?: string
  responseBody?: string
  error?: unknown
}) {
  const errorDetails =
    error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : error === undefined
        ? undefined
        : { message: String(error) }

  console.error(
    "upstream_api_failure",
    JSON.stringify({
      timestamp: new Date().toISOString(),
      requestId,
      durationMs,
      method,
      endpoint,
      url,
      status,
      statusText,
      responseBody,
      error: errorDetails,
    }),
  )
}

export async function POST(request: Request) {
  const requestId = randomUUID()
  const startedAt = performance.now()
  const endpoint = ENDPOINTS.uploadRaw
  let upstreamUrl: URL | undefined

  try {
    const payload = await request.text()
    const authorization = getAuthorization(request)
    upstreamUrl = getUpstreamUrl(endpoint)

    const response = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(authorization && { authorization }),
      },
      body: payload,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })

    const responseBody = await response.text()
    if (!response.ok) {
      logUpstreamFailure({
        requestId,
        durationMs: Math.round(performance.now() - startedAt),
        method: "POST",
        endpoint,
        url: upstreamUrl.toString(),
        status: response.status,
        statusText: response.statusText,
        responseBody,
      })
    }

    return new Response(responseBody, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? "application/json",
        "X-Request-ID": requestId,
      },
    })
  } catch (error) {
    logUpstreamFailure({
      requestId,
      durationMs: Math.round(performance.now() - startedAt),
      method: "POST",
      endpoint,
      url: upstreamUrl?.toString(),
      error,
    })
    const timedOut = isUpstreamTimeout(error)
    return NextResponse.json(
      {
        error: timedOut
          ? "Upstream request timed out"
          : "Failed to send test run to upstream service",
      },
      {
        status: timedOut ? 504 : 502,
        headers: { "X-Request-ID": requestId },
      },
    )
  }
}

export async function GET(request: Request) {
  const requestId = randomUUID()
  const startedAt = performance.now()
  const endpoint = ENDPOINTS.testRuns
  let sourceUrl: URL | undefined

  try {
    sourceUrl = getUpstreamUrl(endpoint)
    sourceUrl.searchParams.set("workspaceId", "1")
    const authorization = getAuthorization(request)

    const response = await fetch(sourceUrl, {
      cache: "no-store",
      headers: authorization ? { authorization } : undefined,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })

    if (!response.ok) {
      const responseBody = await response.text()
      logUpstreamFailure({
        requestId,
        durationMs: Math.round(performance.now() - startedAt),
        method: "GET",
        endpoint,
        url: sourceUrl.toString(),
        status: response.status,
        statusText: response.statusText,
        responseBody,
      })
      return NextResponse.json(
        { error: "Failed to fetch test runs from upstream service" },
        {
          status: response.status,
          headers: { "X-Request-ID": requestId },
        },
      )
    }

    const data = (await response.json()) as TestRunSummary[]
    return NextResponse.json(data, {
      headers: { "X-Request-ID": requestId },
    })
  } catch (error) {
    logUpstreamFailure({
      requestId,
      durationMs: Math.round(performance.now() - startedAt),
      method: "GET",
      endpoint,
      url: sourceUrl?.toString(),
      error,
    })
    const timedOut = isUpstreamTimeout(error)
    return NextResponse.json(
      {
        error: timedOut
          ? "Upstream request timed out"
          : "Failed to fetch test runs from upstream service",
      },
      {
        status: timedOut ? 504 : 502,
        headers: { "X-Request-ID": requestId },
      },
    )
  }
}
