import { type NextRequest, NextResponse } from "next/server";

/**
 * The app reads and writes files on this computer, so only this computer may use it. Checking the
 * host also stops a website that points its own domain at 127.0.0.1.
 */
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (host === "localhost" || host === "127.0.0.1") return NextResponse.next();
  return new NextResponse("KampuSab only answers on this computer", { status: 403 });
}

// Next.js fetches the pictures it optimizes without a host, and they hold nothing private.
export const config = { matcher: "/((?!_next/static|_next/image|mascot/).*)" };
