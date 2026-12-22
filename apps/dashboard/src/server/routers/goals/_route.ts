import { remove } from "./delete";
import { list } from "./list";
import { stats } from "./stats";
import { upsert } from "./upsert";

export const goalsRouter = { list, upsert, delete: remove, stats };
