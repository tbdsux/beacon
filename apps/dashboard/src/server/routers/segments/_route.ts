import { remove } from "./delete";
import { list } from "./list";
import { upsert } from "./upsert";

export const segmentsRouter = { list, upsert, delete: remove };
