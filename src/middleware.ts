import { type NextRequest, NextResponse } from "next/server";
import { isSessionId, SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";

/** Gives every browser its session. */
export function middleware(request: NextRequest) {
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
// The home page needs its own entry: the pattern does not match the base path alone.
export const config = { matcher: ["/", "/((?!_next/static|_next/image|mascot/|fonts/|preview\\.png).*)"] };
