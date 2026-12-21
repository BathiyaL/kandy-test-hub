"use client"

import { useMemo, useState } from "react"
import useSWR from "swr"
import Link from "next/link"
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock3,
  Search,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BrunoJsonViewer } from "@/components/bruno-json-viewer"
import {
  formatDuration,
  getCollectionFolder,
  getRequestName,
  parseBrunoReport,
  statusIsFail,
  statusIsPass,
  type BrunoIteration,
  type BrunoRequestResult,
  type BrunoReport,
} from "@/lib/bruno-report"
import { cn } from "@/lib/utils"
import type { TestRunSummary } from "@/lib/test-data"

type DetailTab = "Request" | "Response" | "Tests" | "Assertions" | "Errors"
type StatusFilter = "All requests" | "Passed" | "Failed"
const TABS: DetailTab[] = ["Request", "Response", "Tests", "Assertions", "Errors"]

const fetcher = async (url: string): Promise<unknown> => {
  const response = await fetch(url)
  const body = await response.json().catch(() => null) as unknown
  if (!response.ok) {
    const message = isRecord(body) && typeof body.error === "string" ? body.error : `Request failed (${response.status})`
    throw new Error(message)
  }
  return body
}

export function BrunoReportViewer({ runId }: { runId: string }) {
  const { data, error, isLoading } = useSWR(`/api/test-runs/${encodeURIComponent(runId)}/report`, fetcher)
  const { data: summaries, isLoading: summariesLoading } = useSWR<TestRunSummary[]>(
    "/api/test-runs",
    async (url: string) => {
      const response = await fetcher(url)
      return Array.isArray(response) ? response as TestRunSummary[] : []
    },
  )
  const matchingSummary = summaries?.find((summary) => String(summary.testRunId) === runId)
  const parsed = useMemo(() => {
    if (data === undefined) return null
    try {
      const report = parseBrunoReport(data)
      const metadata = report.metadata
      return {
        report: {
          ...report,
          metadata: {
            ...metadata,
            testRunId: metadata.testRunId ?? matchingSummary?.testRunId,
            name: metadata.name?.trim() || matchingSummary?.name,
            systemUnderTest: metadata.systemUnderTest?.trim() || matchingSummary?.systemUnderTest,
            buildVersion: metadata.buildVersion?.trim() || matchingSummary?.buildVersion,
            executedAt: metadata.executedAt?.trim() || matchingSummary?.executedAt,
            source: metadata.source?.trim() || matchingSummary?.source,
            executedUser: metadata.executedUser?.trim() || matchingSummary?.executedUser,
          },
        },
        error: null,
      }
    } catch (parseError) {
      return { report: null, error: parseError instanceof Error ? parseError.message : "Unsupported Bruno report." }
    }
  }, [data, matchingSummary])

  if (isLoading || summariesLoading) return <ReportState title="Loading test run" description="Fetching the Bruno execution report…" />
  if (error) return <ReportState title="Couldn’t load this test run" description={error.message} isError />
  if (parsed?.error) return <ReportState title="Unsupported report" description={parsed.error} isError />
  if (!parsed?.report) return <ReportState title="No report data" description="The API returned an empty response." />

  return <ReportContent runId={runId} report={parsed.report} />
}

function ReportContent({ runId, report }: { runId: string; report: BrunoReport }) {
  const [iterationIndex, setIterationIndex] = useState(0)
  const iteration = report.iterations.find((item) => item.iterationIndex === iterationIndex) ?? report.iterations[0]
  const results = iteration?.results ?? []
  const summary = getSummary(iteration)
  const status = report.metadata.executionStatus || (summary.failedRequests > 0 ? "Failed" : "Passed")
  const totalDuration = typeof report.metadata.duration === "number"
    ? report.metadata.duration
    : results.reduce((total, result) => total + (Number(result.runDuration) || 0), 0)
  const passPercent = summary.totalRequests ? Math.round(summary.passedRequests / summary.totalRequests * 100) : 0

  return (
    <main className="flex-1 space-y-5 p-4 text-foreground sm:p-6 lg:p-8">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-5">
        <Link href="/" className="flex w-fit items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-3.5" /> Test Runs <span>/</span> <span className="text-primary">#{runId}</span>
        </Link>

        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-balance">
              {report.metadata.name?.trim() || `Test Run #${runId}`}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span>Run #{report.metadata.testRunId ?? runId}</span>
              <span className="rounded bg-muted px-2 py-0.5 text-foreground">{report.metadata.systemUnderTest || "—"}</span>
              <span>Build {report.metadata.buildVersion || "—"}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Created: {formatDate(report.metadata.executedAt)}{report.metadata.source ? ` · ${report.metadata.source}` : ""}
            </p>
          </div>
          <span className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", isStatusFailed(status) ? "bg-fail/10 text-fail" : "bg-pass/10 text-pass")}>
            {status}
          </span>
        </header>

        <section aria-label="Execution summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Metric label="Requests" total={summary.totalRequests} passed={summary.passedRequests} failed={summary.failedRequests} />
          <Metric label="Tests" total={summary.totalTests} passed={summary.passedTests} failed={summary.failedTests} />
          <Metric label="Assertions" total={summary.totalAssertions} passed={summary.passedAssertions} failed={summary.failedAssertions} />
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Duration</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{formatDuration(totalDuration)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Execution time</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Pass rate</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{passPercent}%</p>
            <p className="mt-1 text-xs text-muted-foreground">Request pass rate</p>
          </div>
        </section>

        <div className="flex h-5 overflow-hidden rounded-md bg-muted" role="img" aria-label={`${summary.passedRequests} passed, ${summary.failedRequests} failed requests`}>
          {summary.passedRequests > 0 && <div className="flex items-center justify-center bg-pass text-[10px] font-medium text-primary-foreground" style={{ width: `${passPercent}%` }}>{summary.passedRequests}</div>}
          {summary.failedRequests > 0 && <div className="flex items-center justify-center bg-fail text-[10px] font-medium text-primary-foreground" style={{ width: `${100 - passPercent}%` }}>{summary.failedRequests}</div>}
        </div>

        <ReportExplorer
          key={`${runId}-${iteration?.iterationIndex ?? 0}`}
          results={results}
          iterations={report.iterations}
          selectedIteration={iteration?.iterationIndex ?? 0}
          onIterationChange={setIterationIndex}
        />
      </div>
    </main>
  )
}

function ReportExplorer({
  results,
  iterations,
  selectedIteration,
  onIterationChange,
}: {
  results: BrunoRequestResult[]
  iterations: BrunoIteration[]
  selectedIteration: number
  onIterationChange: (index: number) => void
}) {
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<StatusFilter>("All requests")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [activeTab, setActiveTab] = useState<DetailTab>("Request")
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const visible = useMemo(() => results.map((result, index) => ({ result, index })).filter(({ result }) => {
    const requestName = getRequestName(result).toLowerCase()
    const folder = getCollectionFolder(result).toLowerCase()
    const matchesSearch = !search.trim() || requestName.includes(search.trim().toLowerCase()) || folder.includes(search.trim().toLowerCase())
    const matchesStatus = filter === "All requests" || (filter === "Passed" ? statusIsPass(result.status) : statusIsFail(result.status))
    return matchesSearch && matchesStatus
  }), [results, search, filter])

  const groups = useMemo(() => {
    const map = new Map<string, { result: BrunoRequestResult; index: number }[]>()
    for (const item of visible) {
      const folder = getCollectionFolder(item.result)
      map.set(folder, [...(map.get(folder) ?? []), item])
    }
    return Array.from(map.entries())
  }, [visible])

  const selected = results[selectedIndex] ?? visible[0]?.result
  const selectedOriginalIndex = results[selectedIndex] ? selectedIndex : visible[0]?.index
  const changeSelected = (index: number) => {
    setSelectedIndex(index)
    setActiveTab("Request")
  }

  return (
    <section className="grid min-h-[520px] overflow-hidden rounded-lg border border-border bg-card lg:h-[min(720px,calc(100vh-365px))] lg:min-h-[500px] lg:grid-cols-[minmax(260px,32%)_1fr]" aria-label="Bruno report details">
      <aside className="flex min-h-64 min-w-0 flex-col border-b border-border lg:min-h-0 lg:border-b-0 lg:border-r" aria-label="Request navigation">
        <div className="flex items-center justify-between px-3 py-2.5">
          <h2 className="text-xs font-semibold">Requests</h2>
          {iterations.length > 1 && (
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              Iteration
              <select value={selectedIteration} onChange={(event) => onIterationChange(Number(event.target.value))} className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground">
                {iterations.map((item) => <option key={item.iterationIndex} value={item.iterationIndex}>{item.iterationIndex + 1}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="flex flex-col gap-2 px-3 pb-2">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search requests…" className="h-8 pl-8 text-xs" aria-label="Search requests" />
          </label>
          <select value={filter} onChange={(event) => setFilter(event.target.value as StatusFilter)} className="h-8 rounded-md border border-input bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Filter requests by status">
            <option>All requests</option><option>Passed</option><option>Failed</option>
          </select>
          <p className="text-[11px] text-muted-foreground">{visible.length} {visible.length === 1 ? "request" : "requests"}</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {groups.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">No requests match this filter.</p>
          ) : groups.map(([folder, items]) => {
            const isCollapsed = collapsed.has(folder)
            const failures = items.filter(({ result }) => statusIsFail(result.status)).length
            return (
              <div key={folder}>
                <button onClick={() => setCollapsed((current) => {
                  const next = new Set(current)
                  if (next.has(folder)) next.delete(folder); else next.add(folder)
                  return next
                })} className="sticky top-0 z-[1] flex w-full items-center gap-2 border-y border-border/70 bg-muted/80 px-3 py-2 text-left text-xs font-semibold backdrop-blur-sm">
                  {isCollapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                  <span className="min-w-0 flex-1 truncate">{folder} ({items.length})</span>
                  {failures > 0 && <span className="text-fail">{failures}</span>}
                </button>
                {!isCollapsed && items.map(({ result, index }) => (
                  <RequestRow key={`${index}-${getRequestName(result)}`} result={result} selected={selectedOriginalIndex === index} onClick={() => changeSelected(index)} />
                ))}
              </div>
            )
          })}
        </div>
      </aside>

      <div className="flex min-h-[360px] min-w-0 flex-col">
        {selected ? <RequestDetails result={selected} activeTab={activeTab} setActiveTab={setActiveTab} /> : <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Select a request to inspect its details.</div>}
      </div>
    </section>
  )
}

function RequestRow({ result, selected, onClick }: { result: BrunoRequestResult; selected: boolean; onClick: () => void }) {
  const passed = statusIsPass(result.status)
  const failed = statusIsFail(result.status)
  const method = result.request?.method?.toUpperCase() || "—"
  return (
    <button onClick={onClick} aria-current={selected ? "true" : undefined} className={cn("flex min-h-9 w-full items-center gap-2 border-b border-border/50 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/60", selected && "border-l-[3px] border-l-primary bg-primary/10 pl-[9px]")}>
      {passed ? <Check className="size-3.5 shrink-0 text-pass" aria-label="Passed" /> : failed ? <X className="size-3.5 shrink-0 text-fail" aria-label="Failed" /> : <CircleAlert className="size-3.5 shrink-0 text-muted-foreground" aria-label="Unknown status" />}
      <span className={cn("w-10 shrink-0 text-[10px] font-semibold", methodColor(method))}>{method}</span>
      <span className="min-w-0 flex-1 truncate">{getRequestName(result)}</span>
    </button>
  )
}

function RequestDetails({ result, activeTab, setActiveTab }: { result: BrunoRequestResult; activeTab: DetailTab; setActiveTab: (tab: DetailTab) => void }) {
  const method = result.request?.method?.toUpperCase() || "—"
  const url = result.request?.url || result.response?.url || "URL unavailable"
  const statusCode = result.response?.status ?? "—"
  const passed = statusIsPass(result.status)
  const failed = statusIsFail(result.status)
  const responseTime = typeof result.response?.responseTime === "number" ? `${result.response.responseTime} ms` : "—"

  return (
    <>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mb-2 text-[11px] text-muted-foreground">{result.path || result.test?.filename || "Request details"}</p>
            <h2 className="truncate text-base font-medium">{getRequestName(result)}</h2>
          </div>
          <span className={cn("shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold", passed ? "bg-pass/10 text-pass" : failed ? "bg-fail/10 text-fail" : "bg-muted text-muted-foreground")}>{passed ? "PASSED" : failed ? "FAILED" : "UNKNOWN"}</span>
        </div>
        <div className="flex min-w-0 items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
          <span className={cn("shrink-0 font-bold", methodColor(method))}>{method}</span>
          <span className="min-w-0 break-all text-foreground">{url}</span>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className={cn("font-semibold", Number(statusCode) >= 400 ? "text-fail" : "text-pass")}>{statusCode}{result.response?.statusText ? ` ${result.response.statusText}` : ""}</span>
          <span className="text-muted-foreground">{responseTime}</span>
          <span className={cn("font-medium", passed ? "text-pass" : failed ? "text-fail" : "text-muted-foreground")}>{passed ? "PASSED" : failed ? "FAILED" : "UNCLASSIFIED"}</span>
        </div>
      </div>

      <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-4" aria-label="Request detail tabs">
        {TABS.map((tab) => <button key={tab} onClick={() => setActiveTab(tab)} aria-current={activeTab === tab ? "page" : undefined} className={cn("shrink-0 border-b-2 px-2.5 py-2.5 text-xs transition-colors", activeTab === tab ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{tab}</button>)}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {activeTab === "Request" && <RequestTab result={result} />}
        {activeTab === "Response" && <ResponseTab result={result} />}
        {activeTab === "Tests" && <TestsTab result={result} />}
        {activeTab === "Assertions" && <AssertionsTab result={result} />}
        {activeTab === "Errors" && <ErrorsTab result={result} />}
      </div>
    </>
  )
}

function RequestTab({ result }: { result: BrunoRequestResult }) {
  return <div className="flex flex-col gap-4"><Section title="Headers"><BrunoJsonViewer value={result.request?.headers} emptyLabel="No request headers" /></Section><Section title="Body"><BrunoJsonViewer value={result.request?.data} emptyLabel="No request body" /></Section></div>
}

function ResponseTab({ result }: { result: BrunoRequestResult }) {
  return <div className="flex flex-col gap-4"><Section title="Headers"><BrunoJsonViewer value={result.response?.headers} emptyLabel="No response headers" /></Section><Section title="Body"><BrunoJsonViewer value={result.response?.data} emptyLabel="No response body" /></Section></div>
}

function TestsTab({ result }: { result: BrunoRequestResult }) {
  const tests = result.testResults ?? []
  if (!tests.length) return <EmptyDetail message="No test results for this request." />
  return <div className="flex flex-col gap-2">{tests.map((test, index) => <ResultLine key={`${index}-${test.description}`} passed={statusIsPass(test.status)} failed={statusIsFail(test.status)} title={test.description || `Test ${index + 1}`} detail={test.error || undefined} />)}</div>
}

function AssertionsTab({ result }: { result: BrunoRequestResult }) {
  const assertions = result.assertionResults ?? []
  if (!assertions.length) return <EmptyDetail message="No assertions for this request." />
  return <div className="flex flex-col gap-2">{assertions.map((assertion, index) => <div key={`${index}-${assertion.lhs}`} className="rounded-md border border-border p-3">
    <div className="flex items-start justify-between gap-3"><code className="break-all text-xs">{assertion.lhs || "Assertion"} <span className="text-primary">{assertion.operator || ""}</span> {String(assertion.rhs ?? "")}</code><ResultStatus passed={statusIsPass(assertion.status)} failed={statusIsFail(assertion.status)} /></div>
    {assertion.error && <p className="mt-2 text-xs text-fail">{assertion.error}</p>}
  </div>)}</div>
}

function ErrorsTab({ result }: { result: BrunoRequestResult }) {
  const error = result.error
  if (error === undefined || error === null || error === "") return <EmptyDetail message="No request execution errors." />
  return <div className="rounded-md border border-fail/30 bg-fail/5 p-3 text-sm text-fail"><BrunoJsonViewer value={error} emptyLabel="No errors" /></div>
}

function ResultLine({ passed, failed, title, detail }: { passed: boolean; failed: boolean; title: string; detail?: string }) {
  return <div className="flex items-start gap-2 rounded-md border border-border p-3"><ResultStatus passed={passed} failed={failed} /><div className="min-w-0"><p className="text-sm">{title}</p>{detail && <p className="mt-1 break-words text-xs text-fail">{detail}</p>}</div></div>
}

function ResultStatus({ passed, failed }: { passed: boolean; failed: boolean }) {
  return <span className={cn("mt-0.5 inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold", passed ? "text-pass" : failed ? "text-fail" : "text-muted-foreground")}>{passed ? <Check className="size-3.5" /> : failed ? <X className="size-3.5" /> : <CircleAlert className="size-3.5" />}{passed ? "PASS" : failed ? "FAIL" : "—"}</span>
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="flex flex-col gap-2"><h3 className="text-xs font-semibold">{title}</h3>{children}</section>
}

function EmptyDetail({ message }: { message: string }) {
  return <div className="flex min-h-28 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">{message}</div>
}

function Metric({ label, total, passed, failed }: { label: string; total: number; passed: number; failed: number }) {
  return <div className="rounded-lg border border-border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{total}</p><p className="mt-1 text-xs text-muted-foreground"><span className="text-pass">{passed} passed</span><span className="px-1">·</span><span className="text-fail">{failed} failed</span></p></div>
}

function ReportState({ title, description, isError = false }: { title: string; description: string; isError?: boolean }) {
  return <main className="flex flex-1 items-center justify-center px-4 py-10"><div className="flex max-w-md flex-col items-center gap-3 text-center"><span className={cn("flex size-11 items-center justify-center rounded-full", isError ? "bg-fail/10 text-fail" : "bg-muted text-muted-foreground")}>{isError ? <AlertCircle /> : <Clock3 />}</span><h1 className="text-lg font-semibold">{title}</h1><p className="text-sm leading-relaxed text-muted-foreground">{description}</p><Button variant="outline" onClick={() => window.location.reload()}>Try again</Button><Link href="/" className="text-sm text-primary hover:underline">Back to test runs</Link></div></main>
}

function getSummary(iteration?: BrunoIteration) {
  const summary = iteration?.summary
  const results = iteration?.results ?? []
  const passedRequests = summary?.passedRequests ?? results.filter((result) => statusIsPass(result.status)).length
  const failedRequests = summary?.failedRequests ?? results.filter((result) => statusIsFail(result.status)).length
  const totalRequests = summary?.totalRequests ?? results.length
  const totalTests = summary?.totalTests ?? results.reduce((total, result) => total + (result.testResults?.length ?? 0), 0)
  const passedTests = summary?.passedTests ?? results.reduce((total, result) => total + (result.testResults?.filter((item) => statusIsPass(item.status)).length ?? 0), 0)
  const failedTests = summary?.failedTests ?? results.reduce((total, result) => total + (result.testResults?.filter((item) => statusIsFail(item.status)).length ?? 0), 0)
  const totalAssertions = summary?.totalAssertions ?? results.reduce((total, result) => total + (result.assertionResults?.length ?? 0), 0)
  const passedAssertions = summary?.passedAssertions ?? results.reduce((total, result) => total + (result.assertionResults?.filter((item) => statusIsPass(item.status)).length ?? 0), 0)
  const failedAssertions = summary?.failedAssertions ?? results.reduce((total, result) => total + (result.assertionResults?.filter((item) => statusIsFail(item.status)).length ?? 0), 0)
  return { totalRequests, passedRequests, failedRequests, totalTests, passedTests, failedTests, totalAssertions, passedAssertions, failedAssertions }
}

function formatDate(value?: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function methodColor(method: string) {
  if (method === "GET") return "text-pass"
  if (method === "POST") return "text-blocked"
  if (method === "PUT" || method === "PATCH") return "text-primary"
  if (method === "DELETE") return "text-fail"
  return "text-muted-foreground"
}

function isStatusFailed(status: string) {
  return ["failed", "fail", "error"].includes(status.toLowerCase())
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}