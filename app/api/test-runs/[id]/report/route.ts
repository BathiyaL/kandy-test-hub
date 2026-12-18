import { NextResponse } from "next/server"
import brunoSampleReport from "@/lib/bruno-sample-50-requests.json"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: "Invalid test run ID." }, { status: 400 })
  }

  // Temporary fixture response. The live GET /api/v1/test-runs/{id} call is intentionally disabled for now.
  return NextResponse.json(brunoSampleReport)
}