import { createHash } from "node:crypto";

/** How a session is written down: a hash, so that reading it is not enough to take the session over. */
export const ownerOf = (session: string) => createHash("sha256").update(session).digest("hex");
