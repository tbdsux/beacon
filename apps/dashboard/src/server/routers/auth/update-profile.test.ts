import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../../auth/password";
import { updateProfile } from "./update-profile";

const me = {
  id: "u1",
  email: "me@test.dev",
  name: "Me",
  role: "viewer" as const,
  totpEnabled: false,
};
const findFirst = vi.fn();
const where = vi.fn(async () => {});
const set = vi.fn(() => ({ where }));
const hits = vi.fn(() => Promise.resolve(1));

vi.mock("../../services", () => ({
  getServices: () => ({
    db: { query: { users: { findFirst } }, update: () => ({ set }) },
    redis: { eval: hits },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve({ user: me, sessionId: "s1" }),
  toSafeUser: (user: typeof me) => user,
}));

const run = (input: { name: string; email: string; currentPassword: string }) =>
  call(updateProfile, input, {
    context: {
      request: new Request("http://localhost"),
      resHeaders: new Headers(),
    },
  });

describe("updateProfile", () => {
  beforeEach(async () => {
    findFirst.mockReset();
    set.mockClear();
    where.mockReset();
    hits.mockResolvedValue(1);
    findFirst.mockResolvedValueOnce({
      ...me,
      passwordHash: await hashPassword("correct-horse"),
    });
  });

  it("renames without a password when the email is unchanged", async () => {
    await run({ name: " New ", email: "ME@test.dev", currentPassword: "" });

    expect(findFirst).not.toHaveBeenCalled();
    expect(set).toHaveBeenCalledWith({ name: "New", email: "me@test.dev" });
  });

  it("rejects an email change with a wrong password", async () => {
    await expect(
      run({ name: "Me", email: "new@test.dev", currentPassword: "nope" }),
    ).rejects.toThrow(/incorrect/);
    expect(set).not.toHaveBeenCalled();
  });

  it("rejects an email another user has", async () => {
    where.mockRejectedValueOnce(
      Object.assign(new Error("duplicate key"), { cause: { code: "23505" } }),
    );

    await expect(
      run({
        name: "Me",
        email: "taken@test.dev",
        currentPassword: "correct-horse",
      }),
    ).rejects.toThrow(/already exists/);
  });

  it("throttles password checks per account", async () => {
    hits.mockResolvedValueOnce(11);

    await expect(
      run({ name: "Me", email: "new@test.dev", currentPassword: "guess" }),
    ).rejects.toThrow(/too many/i);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("changes the email with the right password", async () => {
    await run({
      name: "Me",
      email: "new@test.dev",
      currentPassword: "correct-horse",
    });

    expect(set).toHaveBeenCalledWith({ name: "Me", email: "new@test.dev" });
  });
});
