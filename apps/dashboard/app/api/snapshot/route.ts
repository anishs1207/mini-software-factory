import { NextResponse } from "next/server";
import { liveSnapshot } from "../../../lib/live";

export const dynamic = "force-dynamic";
export async function GET() {
  const snapshot = await liveSnapshot();
  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
