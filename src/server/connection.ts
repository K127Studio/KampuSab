import "server-only";
import { cookies, headers } from "next/headers";
import { type Connection, parseConnection } from "@/core/models";
import { SESSION_DAYS } from "@/lib/session";

/**
 * The visitor's own Gemini key. It stays in a cookie of their browser that page scripts cannot
 * read, and in memory while a translation runs. Never write it to a file, a log or a page.
 */
const COOKIE = "kampusab-gemini";

export async function currentConnection(): Promise<Connection | undefined> {
  return parseConnection((await cookies()).get(COOKIE)?.value);
}

export async function saveConnection(connection: Connection) {
  const from = await headers();
  const isSecure = from.get("x-forwarded-proto")?.startsWith("https") ?? false;
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(from.get("host") ?? "");
  if (!isSecure && !isLocal) throw new Error("needsHttps");
  (await cookies()).set(COOKIE, JSON.stringify(connection), {
    httpOnly: true, sameSite: "strict", secure: isSecure, path: "/", maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export const forgetConnection = async () => void (await cookies()).delete(COOKIE);

/** What the page may know about it: never the key itself. */
export async function connectionView() {
  const connection = await currentConnection();
  if (!connection) return undefined;
  const { key, models, preferred } = connection;
  return { keyEnd: key.slice(-4), models, preferred };
}
export type ConnectionView = NonNullable<Awaited<ReturnType<typeof connectionView>>>;
