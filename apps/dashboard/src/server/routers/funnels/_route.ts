import { remove } from "./delete";
import { evaluate } from "./evaluate";
import { list } from "./list";
import { upsert } from "./upsert";

export const funnelsRouter = { list, upsert, delete: remove, evaluate };
