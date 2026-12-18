"use client"

import { useState } from "react"
import { Check, Copy, FileJson2 } from "lucide-react"
import { Button } from "@/components/ui/button"

export function BrunoJsonViewer({ value, emptyLabel = "No payload" }: { value: unknown; emptyLabel?: string }) {
  const [copied, setCopied] = useState(false)
  const empty = value === undefined || value === null || value === ""
  const text = empty
    ? ""
    : typeof value === "string"
      ? tryFormatJson(value)
      : JSON.stringify(value, null, 2)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  if (empty) {
    return (
      <div className="flex min-h-28 items-center justify-center rounded-md border border-border bg-muted/30 text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    )
  }

  return (
    <section className="overflow-hidden rounded-md border border-border bg-muted/30" aria-label="Formatted JSON">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <FileJson2 className="size-4" /> JSON
        </span>
        <div className="flex items-center gap-2">
          {copied && <span role="status" className="text-xs text-muted-foreground">Copied</span>}
          <Button variant="ghost" size="icon-sm" aria-label="Copy JSON" onClick={copy}>
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
      </div>
      <pre className="max-h-[28rem] overflow-auto p-4 font-mono text-xs leading-6 text-foreground">
        <code>{highlightJson(text)}</code>
      </pre>
    </section>
  )
}

function tryFormatJson(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value) as unknown, null, 2)
  } catch {
    return value
  }
}

function highlightJson(text: string) {
  const tokenPattern = /(\"(?:\\.|[^\"\\])*\"(?=\s*:)|\"(?:\\.|[^\"\\])*\"|-?\b\d+(?:\.\d+)?\b|\b(?:true|false|null)\b)/g
  const children: React.ReactNode[] = []
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > cursor) children.push(text.slice(cursor, match.index))
    const token = match[0]
    const isKey = /^\"/.test(token) && /^\"(?:\\.|[^\"\\])*\"\s*:/.test(text.slice(match.index))
    const className = isKey
      ? "text-primary"
      : token.startsWith('"')
        ? "text-pass"
        : /^(true|false|null)$/.test(token)
          ? "text-blocked"
          : "text-fail"
    children.push(<span key={match.index} className={className}>{token}</span>)
    cursor = match.index + token.length
  }

  if (cursor < text.length) children.push(text.slice(cursor))
  return children
}