import { accept } from "./accept";
import { create } from "./create";
import { get } from "./get";
import { list } from "./list";
import { renew } from "./renew";
import { revoke } from "./revoke";

export const invitesRouter = { list, create, renew, revoke, get, accept };
