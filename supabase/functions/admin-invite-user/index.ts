import { createInvitationHandler } from "./handler.ts";

Deno.serve(createInvitationHandler({ env: (name) => Deno.env.get(name) }));
