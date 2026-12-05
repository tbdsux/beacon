import { emailEnabled } from "../../email";
import { authedProcedure } from "../../orpc";

/** Which delivery channels can be picked; email needs SMTP configured in Settings. */
export const channels = authedProcedure.handler(async ({ context }) => ({
  email: await emailEnabled(context.db),
}));
