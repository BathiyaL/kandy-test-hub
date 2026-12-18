import { BrunoReportViewer } from "@/components/bruno-report-viewer"
import { Sidebar } from "@/components/sidebar"
import { Topbar } from "@/components/topbar"

export default async function TestRunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
    return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <BrunoReportViewer runId={id} />
      </div>
    </div>
  )
}