import { health } from "./health";
import { queues } from "./queues";
import { retryJob } from "./retry-job";

export const systemRouter = { health, queues, retryJob };
