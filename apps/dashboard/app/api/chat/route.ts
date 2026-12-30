import { NextRequest, NextResponse } from "next/server";
import { spawn } from "node:child_process";
import path from "node:path";

export const dynamic = "force-dynamic";

function managerTurn(message: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const script = path.resolve(
      process.cwd(),
      "..",
      "agents",
      "dashboard-manager-turn.sh",
    );
    const child = spawn("bash", [script], {
      cwd: path.resolve(process.cwd(), "..", ".."),
      env: process.env,
      windowsHide: true,
    });
    let output = "";
    let errors = "";
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("Manager turn timed out."));
    }, 240000);
    child.stdout.on("data", (data: Buffer) => {
      output += data.toString();
      if (output.length > 200000) child.kill();
    });
    child.stderr.on("data", (data: Buffer) => {
      errors += data.toString();
      if (errors.length > 20000) child.kill();
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code === 0)
        resolve(
          output.trim() ||
            "The manager completed the turn without a text response.",
        );
      else
        reject(
          new Error(
            errors.includes("not configured")
              ? "Manager credentials are not configured on this host."
              : errors.includes("in progress")
                ? "Another dashboard manager turn is in progress."
                : "Manager turn failed. Check the factory host logs.",
          ),
        );
    });
    child.stdin.end(message);
  });
}

export async function POST(request: NextRequest) {
  // The dashboard is a local operator tool. Reject cross-origin browser requests.
  if (request.headers.get("origin") !== request.nextUrl.origin)
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const body = (await request.json().catch(() => null)) as {
    message?: unknown;
  } | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000)
    return NextResponse.json(
      { error: "Enter a request of 1–2000 characters." },
      { status: 400 },
    );
  try {
    return NextResponse.json({ reply: await managerTurn(message) });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Manager turn failed.",
      },
      { status: 503 },
    );
  }
}
