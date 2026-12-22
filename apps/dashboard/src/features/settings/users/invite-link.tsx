import { CopyBlock } from "@/features/websites/copy-block";
import { INVITE_DAYS } from "@/lib/schemas/invites";

export interface InviteResult {
  link: string;
  email: string | null;
  delivery: "none" | "off" | "sent" | "failed";
}

/** The new link, shown once: only its hash is stored. */
export function InviteLink({ invite }: { invite: InviteResult }) {
  const status = {
    none: "Send this link to the person you're inviting.",
    off: "Email isn't set up on this instance, so send them this link yourself.",
    sent: `Emailed to ${invite.email}. You can also send the link yourself.`,
    failed: `The email to ${invite.email} couldn't be sent. The invite still works: send them this link yourself.`,
  }[invite.delivery];

  return (
    <div className="grid min-w-0 gap-3">
      <p
        role={invite.delivery === "failed" ? "alert" : "status"}
        className={
          invite.delivery === "failed" ? "text-destructive text-sm" : "text-sm"
        }
      >
        {status}
      </p>
      <CopyBlock label="invite link" code={invite.link} />
      <p className="text-muted-foreground text-xs">
        It works once and expires in {INVITE_DAYS} days. You can&apos;t see it
        again, but you can make a new one under Pending invites.
      </p>
    </div>
  );
}
