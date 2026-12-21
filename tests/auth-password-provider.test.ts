import { describe, expect, test } from "bun:test";
import { Scrypt } from "lucia";
import { getFunctionName } from "convex/server";
import passwordProvider from "../convex/auth";
import { hashPassword, verifyPasswordHash } from "../convex/passwordActions";
import {
  isPrehashedSecret,
  passwordCrypto,
  toPrehashedSecret,
} from "../convex/lib/passwordProvider";

describe("password provider input validation", () => {
  const { authorize } = (passwordProvider as unknown as {
    options: { authorize: (params: Record<string, unknown>, ctx: object) => Promise<unknown> };
  }).options;

  test("sign-in delegates verification to Node after the account and rate checks", async () => {
    const calls: string[] = [];
    const ctx = {
      async runQuery() {
        if (calls.length === 0) {
          calls.push("account");
          return { accountId: "account", userId: "user", secret: "stored-hash" };
        }
        calls.push("limit");
        return { ok: true };
      },
      async runAction(ref: Parameters<typeof getFunctionName>[0], args: unknown) {
        calls.push(getFunctionName(ref));
        expect(args).toEqual({ hash: "stored-hash", password: "example-password" });
        return true;
      },
      async runMutation() {
        calls.push("reset");
      },
    };
    const result = await authorize({ flow: "signIn", email: "test@example.com", password: "example-password" }, ctx);
    expect(result).toEqual({ userId: "user" });
    expect(calls).toEqual(["account", "limit", "passwordActions:verify", "reset"]);
  });

  test("rate-limited sign-ins stop before password verification", async () => {
    const ctx = {
      async runQuery() {
        return { ok: false, accountId: "limited", userId: "user", secret: "stored-hash" };
      },
    };
    const params = { flow: "signIn", email: "test@example.com", password: "example-password" };
    await expect(authorize(params, ctx)).rejects.toThrow("Invalid credentials");
  });

  for (const [flow, field] of [["signUp", "password"], ["reset-verification", "newPassword"]] as const) {
    test(`${flow} validates user input even when it starts with the internal marker`, async () => {
      const params = {
        flow,
        email: "tester@example.com",
        username: "tester",
        [field]: toPrehashedSecret("noDigits"),
      };
      await expect(authorize(params, {})).rejects.toThrow("include a number");
    });
  }

  test("sign-up hashes a valid marker-prefixed password before storing it", async () => {
    const password = toPrehashedSecret("valid123");
    let stored = "";
    const ctx = {
      async runAction(ref: Parameters<typeof getFunctionName>[0], args: { password: string }) {
        expect(getFunctionName(ref)).toBe("passwordActions:hash");
        return hashPassword(args.password);
      },
      async runMutation(_ref: unknown, { args }: { args: { account: { secret: string } } }) {
        stored = await passwordCrypto.hashSecret(args.account.secret);
        return { account: {}, user: { _id: "test-user" } };
      },
    };
    await authorize({ flow: "signUp", email: "tester@example.com", username: "tester", password }, ctx);
    expect(await verifyPasswordHash(stored, password)).toBe(true);
  });
});

describe("password provider crypto", () => {
  test("hashes stay compatible with Convex Auth's default lucia Scrypt", async () => {
    const legacy = await new Scrypt().hash("Passw0rd-test!");
    expect(await verifyPasswordHash(legacy, "Passw0rd-test!")).toBe(true);
    expect(await verifyPasswordHash(legacy, "wrong")).toBe(false);
    const mine = await hashPassword("Passw0rd-test!");
    expect(await new Scrypt().verify(mine, "Passw0rd-test!")).toBe(true);
  });

  test("preserves Lucia's Unicode normalization and rejects malformed hashes", async () => {
    const old = await new Scrypt().hash("café１２３４");
    expect(await verifyPasswordHash(old, "cafe\u03011234")).toBe(true);
    expect(await verifyPasswordHash(old.slice(0, -1), "café1234")).toBe(false);
    expect(await verifyPasswordHash("invalid", "café1234")).toBe(false);
  });

  test("prehashed secrets are stored verbatim, plain secrets are hashed", async () => {
    const hash = await hashPassword("Passw0rd-test!");
    const prefixed = toPrehashedSecret(hash);
    expect(isPrehashedSecret(prefixed)).toBe(true);
    expect(await passwordCrypto.hashSecret(prefixed)).toBe(hash);
    expect(await passwordCrypto.verifySecret(prefixed, hash)).toBe(false);
    const hashedPlain = await passwordCrypto.hashSecret("Passw0rd-test!");
    expect(hashedPlain).not.toBe("Passw0rd-test!");
    expect(await passwordCrypto.verifySecret("Passw0rd-test!", hashedPlain)).toBe(true);
  });
});
