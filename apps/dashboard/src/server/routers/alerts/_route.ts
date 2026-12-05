import { channels } from "./channels";
import { remove } from "./delete";
import { list } from "./list";
import { testDelivery } from "./test-delivery";
import { upsert } from "./upsert";

export const alertsRouter = {
  list,
  channels,
  upsert,
  delete: remove,
  testDelivery,
};
