import { create } from "./create";
import { remove } from "./delete";
import { get } from "./get";
import { list } from "./list";
import { update } from "./update";
import { updateSharing } from "./update-sharing";

export const websitesRouter = {
  list,
  get,
  create,
  update,
  updateSharing,
  delete: remove,
};
