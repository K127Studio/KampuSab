/** The little of Cloudflare's runtime used here: its full types redefine those of the browser. */
declare module "cloudflare:workers" {
  import type { DurableObjectState } from "@cloudflare/workers-types/index";
  export class DurableObject {
    protected ctx: DurableObjectState;
    constructor(ctx: DurableObjectState, env: unknown);
  }
}
