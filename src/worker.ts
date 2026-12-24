/** The entry on Cloudflare: the app as built by OpenNext, and what it needs around it. */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- absent before the first build
// @ts-ignore: made by the build
import app from "../.open-next/worker.js";
import { BASE_PATH } from "./lib/site";

export { Visitor } from "./server/visitor";

/** /kampuSab, the address until December 2026, /KampuSab and the like. */
const OTHER_CASE = new RegExp(`^${BASE_PATH}(?=/|$)`, "i");

const worker = {
  fetch(request: Request, env: unknown, context: unknown): Response | Promise<Response> {
    const url = new URL(request.url);
    if (OTHER_CASE.test(url.pathname) && !url.pathname.startsWith(BASE_PATH)) {
      url.pathname = url.pathname.replace(OTHER_CASE, BASE_PATH);
      // The redirect once went the other way, for good: browsers that remember it would go round in circles.
      return new Response(null, {
        status: 301,
        headers: { Location: url.href, "Cache-Control": "no-store", "Clear-Site-Data": '"cache"' },
      });
    }
    return app.fetch(request, env, context);
  },
};
export default worker;
