import { type NextRequest, NextResponse } from "next/server";
import { isSessionId, SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";

/**
 * The app reads and writes files on this computer, so only this computer may use it. Checking the
 * host also stops a website that points its own domain at 127.0.0.1.
 */
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (host !== "localhost" && host !== "127.0.0.1") {
    return new NextResponse("KampuSab only answers on this computer", { status: 403 });
  }

  const known = request.cookies.get(SESSION_COOKIE)?.value;
  const session = isSessionId(known) ? known : newSession();
  // The page being rendered now must already see the new session.
  request.cookies.set(SESSION_COOKIE, session);
  const response = NextResponse.next({ request });
  const isPageVisit = request.headers.get("sec-fetch-dest") === "document";
  if (session !== known || isPageVisit) {
    response.cookies.set(SESSION_COOKIE, session, {
      httpOnly: true,
      sameSite: "lax",
      secure: (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https"),
      path: "/",
      maxAge: SESSION_DAYS * 24 * 60 * 60,
    });
  }
  return response;
}

const newSession = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

// Next.js fetches the pictures it optimizes without a host, and they hold nothing private.
export const config = { matcher: "/((?!_next/static|_next/image|mascot/).*)" };
