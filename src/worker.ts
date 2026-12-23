/** The entry on Cloudflare: the app as built by OpenNext, and what it needs around it. */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- absent before the first build
// @ts-ignore: made by the build
import app from "../.open-next/worker.js";
import { BASE_PATH } from "./lib/site";

export { Visitor } from "./server/visitor";

/** /kampusab, /KampuSab and the like. */
const OTHER_CASE = new RegExp(`^${BASE_PATH}(?=/|$)`, "i");

const worker = {
  fetch(request: Request, env: unknown, context: unknown): Response | Promise<Response> {
    const url = new URL(request.url);
    if (OTHER_CASE.test(url.pathname) && !url.pathname.startsWith(BASE_PATH)) {
      url.pathname = url.pathname.replace(OTHER_CASE, BASE_PATH);
      return Response.redirect(url.href, 301);
    }
    return app.fetch(request, env, context);
  },
};
export default worker;
