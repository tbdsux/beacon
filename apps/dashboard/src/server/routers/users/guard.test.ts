import type { Db } from "@beacon/db-postgres";
import { describe, expect, it, vi } from "vitest";
import type { SafeUser } from "../../auth/session";
import {
  assertCanAssign,
  assertCanEdit,
  assertOtherSuperadminRemains,
} from "./_guard";

const user = (role: SafeUser["role"]): SafeUser => ({
  id: "u",
  email: "u@test",
  name: "U",
  role,
  totpEnabled: false,
});

describe("assertCanAssign", () => {
  it("lets admins manage admins and viewers only", () => {
    expect(() =>
      assertCanAssign(user("admin"), "viewer", "admin"),
    ).not.toThrow();
    expect(() =>
      assertCanAssign(user("admin"), "viewer", "superadmin"),
    ).toThrow(/superadmin/);
    expect(() =>
      assertCanAssign(user("admin"), "superadmin", "superadmin"),
    ).toThrow(/superadmin/);
  });

  it("lets superadmins assign any role", () => {
    expect(() =>
      assertCanAssign(user("superadmin"), "viewer", "superadmin"),
    ).not.toThrow();
  });
});

describe("assertCanEdit", () => {
  const target = (role: SafeUser["role"]) => ({ role, email: "t@test" });
  const keep = { email: "t@test", password: "" };

  it("stops admins editing other admins and superadmins", () => {
    expect(() =>
      assertCanEdit(user("admin"), target("viewer"), keep),
    ).not.toThrow();
    expect(() => assertCanEdit(user("admin"), target("admin"), keep)).toThrow(
      /superadmin/,
    );
    expect(() =>
      assertCanEdit(user("admin"), target("superadmin"), keep),
    ).toThrow(/superadmin/);
  });

  it("stops admins changing a viewer's email or password", () => {
    expect(() =>
      assertCanEdit(user("admin"), target("viewer"), {
        ...keep,
        email: "new@test",
      }),
    ).toThrow(/email or password/);
    expect(() =>
      assertCanEdit(user("admin"), target("viewer"), {
        ...keep,
        password: "new-password-123",
      }),
    ).toThrow(/email or password/);
  });

  it("lets superadmins change anyone's email and password", () => {
    expect(() =>
      assertCanEdit(user("superadmin"), target("admin"), {
        email: "new@test",
        password: "new-password-123",
      }),
    ).not.toThrow();
  });
});

describe("assertOtherSuperadminRemains", () => {
  const txWith = (others: number) => {
    const execute = vi.fn(async () => {});
    const tx = {
      execute,
      select: () => ({
        from: () => ({ where: () => Promise.resolve([{ n: others }]) }),
      }),
    } as unknown as Pick<Db, "execute" | "select">;

    return { tx, execute };
  };

  it("takes the lock and refuses to remove the last superadmin", async () => {
    const last = txWith(0);

    await expect(assertOtherSuperadminRemains(last.tx, "t")).rejects.toThrow(
      /at least one superadmin/i,
    );
    expect(last.execute).toHaveBeenCalledOnce();

    await expect(
      assertOtherSuperadminRemains(txWith(1).tx, "t"),
    ).resolves.toBeUndefined();
  });
});
