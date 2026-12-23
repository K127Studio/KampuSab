import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { isSessionId, SESSION_COOKIE } from "@/lib/session";

/**
 * Who is asking, as written in the projects they own. It is a hash, so that reading a project file
 * is not enough to take over its session. The proxy has already given every visitor a cookie.
 */
export async function currentOwner(): Promise<string> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!isSessionId(id)) throw new Error("noSession");
  return createHash("sha256").update(id).digest("hex");
}
