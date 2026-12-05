import { authedProcedure } from "../../orpc";

export const me = authedProcedure.handler(({ context }) => context.user);
