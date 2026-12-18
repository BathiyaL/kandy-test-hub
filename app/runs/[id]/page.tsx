import { BrunoReportViewer } from "@/components/bruno-report-viewer"

export default async function TestRunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <BrunoReportViewer runId={id} />
}