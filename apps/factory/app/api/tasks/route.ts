import { readRegistry } from "../../../lib/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await readRegistry();
  return Response.json(snapshot, {
    status: snapshot.error ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
