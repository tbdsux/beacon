import { create } from "./create";
import { list } from "./list";
import { listAll } from "./list-all";
import { revoke } from "./revoke";
import { revokeAny } from "./revoke-any";

export const apiKeysRouter = { list, create, revoke, listAll, revokeAny };
