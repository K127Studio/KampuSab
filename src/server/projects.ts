import "server-only";
import { type Answer, answer, type Details, Library, type Request } from "./library";

/** The Durable Objects of `visitor.ts`, as this file uses them. */
interface Visitors {
  idFromName(name: string): unknown;
  get(id: unknown, options: { locationHint: string }): {
    ask(owner: string, request: Request, details: unknown[]): Promise<unknown>;
  };
}

// Pages and actions are bundled apart, so shared state lives on globalThis.
const shared = globalThis as typeof globalThis & { kampusab?: Library };

/** Google refuses some countries: its answer depends on where the question comes from. */
const NEAR_GOOGLE = "wnam";

/**
 * Asks for something about the projects of `owner`. On Cloudflare each visitor has a Durable Object
 * of their own; elsewhere this process does it all, with files.
 */
export async function ask<R extends Request>(owner: string, request: R, ...details: Details<R>): Promise<Answer<R>> {
  if (navigator.userAgent === "Cloudflare-Workers") {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { VISITORS } = getCloudflareContext().env as unknown as { VISITORS: Visitors };
    const visitor = VISITORS.get(VISITORS.idFromName(owner), { locationHint: NEAR_GOOGLE });
    return (await visitor.ask(owner, request, details)) as Answer<R>;
  }
  shared.kampusab ??= new Library((await import("./disk")).disk);
  return answer(shared.kampusab, request, owner, details);
}
