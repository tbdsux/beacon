import { changePassword } from "./change-password";
import { deletePasskey } from "./delete-passkey";
import { listPasskeys } from "./list-passkeys";
import { listSessions } from "./list-sessions";
import { login } from "./login";
import { logout } from "./logout";
import { me } from "./me";
import { passkeyLogin } from "./passkey-login";
import { passkeyLoginOptions } from "./passkey-login-options";
import { passkeyRegister } from "./passkey-register";
import { passkeyRegisterOptions } from "./passkey-register-options";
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
  passkeyLoginOptions,
  passkeyLogin,
  passkeyRegisterOptions,
  passkeyRegister,
  listPasskeys,
  deletePasskey,
};
