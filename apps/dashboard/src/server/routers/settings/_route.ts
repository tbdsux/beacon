import { get } from "./get";
import { testEmail } from "./test-email";
import { update } from "./update";
import { updateEmail } from "./update-email";
import { updateGoogle } from "./update-google";

export const settingsRouter = {
  get,
  update,
  updateEmail,
  testEmail,
  updateGoogle,
};
