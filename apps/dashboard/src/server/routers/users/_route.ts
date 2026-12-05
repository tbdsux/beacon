import { create } from "./create";
import { remove } from "./delete";
import { list } from "./list";
import { setWebsiteRole } from "./set-website-role";
import { update } from "./update";

export const usersRouter = {
  list,
  create,
  update,
  delete: remove,
  setWebsiteRole,
};
