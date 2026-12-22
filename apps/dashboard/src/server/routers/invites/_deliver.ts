import { systemSettings, type Db } from "@beacon/db-postgres";
import { isEmailConfigured, sendMail } from "@beacon/shared/server";
import { INVITE_DAYS } from "@/lib/schemas/invites";
import { env } from "../../env";

/**
 * The link to copy, also emailed when the invite names an address and SMTP is set up. A failed
 * email is reported, not thrown: the invite is saved and its link works.
 */
export async function deliverInvite(
  db: Db,
  inviterName: string,
  email: string | null,
  token: string,
) {
  // In the fragment, which browsers never send: access logs and Referer headers can't leak it.
  const link = `${env().APP_URL}/invite#${token}`;

  if (!email) {
    return { link, email, delivery: "none" as const };
  }

  const [settings] = await db.select().from(systemSettings);

  if (!settings || !isEmailConfigured(settings)) {
    return { link, email, delivery: "off" as const };
  }

  try {
    await sendMail(settings, env().AUTH_SECRET, {
      to: email,
      subject: `You're invited to ${settings.instanceName}`,
      text: [
        `${inviterName} invited you to ${settings.instanceName}, a web analytics dashboard.`,
        `Choose your name and password here:\n${link}`,
        `The link works once and expires in ${INVITE_DAYS} days. If you didn't expect this email, ignore it.`,
      ].join("\n\n"),
    });
  } catch (error) {
    console.error(
      "invite email failed:",
      error instanceof Error ? error.message : error,
    );

    return { link, email, delivery: "failed" as const };
  }

  return { link, email, delivery: "sent" as const };
}
