import { invites, users, websiteMembers } from "@beacon/db-postgres";
import type * as SharedServer from "@beacon/shared/server";
import { sendMail } from "@beacon/shared/server";
import { call } from "@orpc/server";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "../../auth/api-key";
import { verifyPassword } from "../../auth/password";
import type { SafeUser } from "../../auth/session";
import { accept } from "./accept";
import { create } from "./create";
import { get } from "./get";
import { renew } from "./renew";
import { revoke } from "./revoke";

type Role = SafeUser["role"];

const SITE = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const OTHER_SITE = "6b2e4d1a-ac5f-4e30-9d9c-4f7081920314";
const INVITE_ID = "5a1d3c0f-9b4e-4d2f-8c8b-3e6f70819203";
const DAY = 86_400_000;

const person = (id: string, role: Role) => ({
  id,
  role,
  name: `Name of ${id}`,
  email: `${id}@test.dev`,
  totpEnabled: false,
});
const pending = () => ({
  id: INVITE_ID,
  tokenHash: hashToken("good"),
  email: null as string | null,
  role: "viewer" as Role,
  websites: [] as { websiteId: string; role: "admin" | "viewer" }[],
  invitedBy: "inviter",
  expiresAt: new Date(Date.now() + DAY),
  createdAt: new Date(),
});

let me: ReturnType<typeof person>;
let inviter: ReturnType<typeof person>;
let invite: ReturnType<typeof pending> | undefined;
/** What accept's DELETE finds: false once another request used the link. */
let unused: boolean;
let emailTaken: boolean;
let smtpHost: string | null;
/** Sites the person asking (or, on accept, the inviter) can see, with their role on each. */
let sites: { id: string; ownerId: string; members: { role: string }[] }[];
let hits: number;
let inserted: { table: unknown; row: unknown }[];
let wheres: unknown[][];

const params = (where: SQL) => new PgDialect().sqlToQuery(where).params;

vi.mock("../../services", () => {
  const insert = (table: unknown) => ({
    values: (row: object) => {
      inserted.push({ table, row });

      const result =
        table === users && emailTaken
          ? Promise.reject(Object.assign(new Error("dup"), { code: "23505" }))
          : Promise.resolve([{ ...person("new", "viewer"), ...row }]);

      // Only the call that is awaited may report the rejection.
      result.catch(() => {});

      return Object.assign(result, {
        returning: () => result,
        onConflictDoNothing: () => result,
      });
    },
  });
  const remove = () => ({
    where: (where: SQL) => ({
      returning: () => {
        wheres.push(params(where));

        return Promise.resolve(unused ? [{ id: INVITE_ID }] : []);
      },
    }),
  });

  return {
    getServices: () => ({
      redis: { eval: () => Promise.resolve(hits) },
      db: {
        query: {
          invites: {
            findFirst: ({ where }: { where: SQL }) => {
              wheres.push(params(where));

              return Promise.resolve(invite && { ...invite, inviter });
            },
          },
          users: {
            findFirst: () =>
              Promise.resolve(emailTaken ? { id: "x" } : undefined),
          },
          websites: { findMany: () => Promise.resolve(sites) },
        },
        select: () => ({
          from: () =>
            Object.assign(
              Promise.resolve([
                {
                  instanceName: "Beacon",
                  smtpHost,
                  mailFrom: smtpHost && "b@test.dev",
                },
              ]),
              { where: () => "subquery" },
            ),
        }),
        insert,
        delete: remove,
        update: () => ({
          set: (row: object) => ({
            where: () => ({
              returning: () => {
                inserted.push({ table: "update", row });

                return Promise.resolve(invite ? [invite] : []);
              },
            }),
          }),
        }),
        transaction: (fn: (tx: object) => Promise<unknown>) =>
          fn({ insert, delete: remove }),
      },
    }),
  };
});
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve({ user: me, sessionId: "s1" }),
  createSession: () => Promise.resolve("beacon_session=new"),
  toSafeUser: (user: SafeUser) => user,
}));
vi.mock("@beacon/shared/server", async (original) => ({
  ...(await original<typeof SharedServer>()),
  sendMail: vi.fn(() => Promise.resolve()),
}));

let resHeaders: Headers;
const options = () => ({
  context: { request: new Request("http://localhost"), resHeaders },
});
const open = { email: "", role: "viewer" as Role, websites: [] };
const form = {
  token: "good",
  name: "New Person",
  email: "typed@test.dev",
  password: "a-long-password",
};
const rowsOf = (table: unknown) =>
  inserted.filter((i) => i.table === table).map((i) => i.row);
const managed = (id: string, role = "admin") => ({
  id,
  ownerId: "owner",
  members: [{ role }],
});

beforeEach(() => {
  me = person("me", "admin");
  inviter = person("inviter", "admin");
  invite = pending();
  unused = true;
  emailTaken = false;
  smtpHost = null;
  sites = [managed(SITE), managed(OTHER_SITE, "viewer")];
  hits = 1;
  inserted = [];
  wheres = [];
  resHeaders = new Headers();
  vi.mocked(sendMail).mockReset().mockResolvedValue(undefined);
});

describe("invites.create", () => {
  it("is for admins, and only a superadmin may invite a superadmin", async () => {
    await expect(
      call(create, { ...open, role: "superadmin" }, options()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    me = person("me", "viewer");
    await expect(call(create, open, options())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(inserted).toEqual([]);

    me = person("me", "superadmin");
    await call(create, { ...open, role: "superadmin" }, options());
    expect(rowsOf(invites)).toMatchObject([{ role: "superadmin" }]);
  });

  it("grants only websites the admin manages", async () => {
    const websites = [{ websiteId: SITE, role: "admin" as const }];

    await expect(
      call(
        create,
        {
          ...open,
          websites: [...websites, { websiteId: OTHER_SITE, role: "viewer" }],
        },
        options(),
      ),
    ).rejects.toThrow(/website not found/i);
    expect(inserted).toEqual([]);

    await call(create, { ...open, websites }, options());
    expect(rowsOf(invites)).toMatchObject([{ websites, invitedBy: "me" }]);
  });

  it("stores only the token's hash, for 7 days", async () => {
    const { link, delivery } = await call(create, open, options());
    const token = link.split("/invite#")[1]!;
    const [row] = rowsOf(invites) as { tokenHash: string; expiresAt: Date }[];

    expect(delivery).toBe("none");
    expect(token).toHaveLength(43);
    expect(row!.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(Math.round((row!.expiresAt.getTime() - Date.now()) / DAY)).toBe(7);
  });

  it("emails the link, and keeps the invite when that fails", async () => {
    const input = { ...open, email: "Vic@Test.dev" };

    await expect(call(create, input, options())).resolves.toMatchObject({
      delivery: "off",
    });
    expect(sendMail).not.toHaveBeenCalled();

    smtpHost = "smtp.test.dev";
    const sent = await call(create, input, options());

    expect(sent.delivery).toBe("sent");
    const [, , mail] = vi.mocked(sendMail).mock.calls[0]!;

    expect(mail.to).toBe("vic@test.dev");
    expect(mail.text).toContain(sent.link);

    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.mocked(sendMail).mockRejectedValue(new Error("connection refused"));
    inserted = [];

    const unsent = await call(create, input, options());

    expect(unsent.delivery).toBe("failed");
    expect(unsent.link).toContain("/invite#");
    expect(rowsOf(invites)).toHaveLength(1);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("invites.renew and invites.revoke", () => {
  it("reach an admin's own invites, and any for a superadmin", async () => {
    await call(renew, { id: INVITE_ID }, options());
    await call(revoke, { id: INVITE_ID }, options());
    expect(wheres).toEqual([
      [INVITE_ID, "me"],
      [INVITE_ID, "me"],
    ]);

    me = person("me", "superadmin");
    wheres = [];
    await call(renew, { id: INVITE_ID }, options());
    await call(revoke, { id: INVITE_ID }, options());
    expect(wheres).toEqual([[INVITE_ID], [INVITE_ID]]);
  });

  it("report an invite that isn't theirs or is gone", async () => {
    invite = undefined;
    unused = false;

    await expect(
      call(renew, { id: INVITE_ID }, options()),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      call(revoke, { id: INVITE_ID }, options()),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("replace the token and the inviter", async () => {
    const { link } = await call(renew, { id: INVITE_ID }, options());

    expect(rowsOf("update")).toMatchObject([
      { tokenHash: hashToken(link.split("#")[1]!), invitedBy: "me" },
    ]);
  });

  it("don't let an admin renew an invite above their role", async () => {
    invite!.role = "superadmin";

    await expect(
      call(renew, { id: INVITE_ID }, options()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(inserted).toEqual([]);
  });
});

describe("invites.get and invites.accept", () => {
  it("look the token up by its hash and say who invited", async () => {
    invite!.email = "vic@test.dev";

    await expect(call(get, { token: "good" }, options())).resolves.toEqual({
      email: "vic@test.dev",
      inviterName: "Name of inviter",
    });
    expect(wheres).toEqual([[hashToken("good")]]);
  });

  it("answer the same for every link that doesn't work", async () => {
    const dead: Record<string, () => void> = {
      "unknown, used or revoked": () => (invite = undefined),
      expired: () => (invite!.expiresAt = new Date(Date.now() - 1)),
      "inviter is now a viewer": () => (inviter = person("inviter", "viewer")),
      "inviter may no longer grant the role": () =>
        (invite!.role = "superadmin"),
    };

    for (const [name, kill] of Object.entries(dead)) {
      invite = pending();
      inviter = person("inviter", "admin");
      kill();

      for (const attempt of [
        call(get, { token: "good" }, options()),
        call(accept, form, options()),
      ]) {
        await expect(attempt, name).rejects.toThrow(/no longer works/);
      }
    }

    expect(inserted).toEqual([]);
    expect(resHeaders.has("set-cookie")).toBe(false);
  });

  it("create the account the invite describes and sign it in", async () => {
    invite = {
      ...pending(),
      email: "vic@test.dev",
      role: "admin",
      websites: [{ websiteId: SITE, role: "viewer" }],
    };

    await call(accept, form, options());

    // The invited address wins over the typed one.
    const [user] = rowsOf(users) as { passwordHash: string }[];

    expect(user).toMatchObject({
      name: "New Person",
      email: "vic@test.dev",
      role: "admin",
    });
    await expect(
      verifyPassword(user!.passwordHash, form.password),
    ).resolves.toBe(true);
    expect(rowsOf(websiteMembers)).toEqual([
      [{ websiteId: SITE, role: "viewer", userId: "new" }],
    ]);
    expect(resHeaders.get("set-cookie")).toBe("beacon_session=new");
  });

  it("use the typed email when the invite names none", async () => {
    await call(accept, form, options());
    expect(rowsOf(users)).toMatchObject([{ email: "typed@test.dev" }]);
  });

  it("leave out websites the inviter no longer manages", async () => {
    invite!.websites = [
      { websiteId: SITE, role: "viewer" },
      { websiteId: OTHER_SITE, role: "admin" },
    ];
    await call(accept, form, options());

    expect(rowsOf(websiteMembers)).toEqual([
      [expect.objectContaining({ websiteId: SITE })],
    ]);
  });

  it("create nothing when another request used the link first", async () => {
    unused = false;

    await expect(call(accept, form, options())).rejects.toThrow(
      /no longer works/,
    );
    expect(inserted).toEqual([]);
    expect(resHeaders.has("set-cookie")).toBe(false);
  });

  it("don't say that an email has an account", async () => {
    emailTaken = true;

    await expect(call(accept, form, options())).rejects.toThrow(
      /^Couldn't create an account/,
    );
    expect(resHeaders.has("set-cookie")).toBe(false);
  });

  it("apply the password rules and the rate limit", async () => {
    await expect(
      call(accept, { ...form, password: "short" }, options()),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    hits = 31;
    await expect(call(accept, form, options())).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(wheres).toEqual([]);
  });
});
