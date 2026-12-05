import { changePassword } from "./change-password";
import { listSessions } from "./list-sessions";
import { login } from "./login";
import { logout } from "./logout";
import { me } from "./me";
import { revokeSession } from "./revoke-session";
import { setupAdmin } from "./setup-admin";
import { totpDisable } from "./totp-disable";
import { totpEnable } from "./totp-enable";
import { totpSetup } from "./totp-setup";
import { updateProfile } from "./update-profile";

export const authRouter = {
  login,
  logout,
  me,
  setupAdmin,
  listSessions,
  revokeSession,
  changePassword,
  updateProfile,
  totpSetup,
  totpEnable,
  totpDisable,
};
