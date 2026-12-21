import { describe, expect, test } from "bun:test";
import { Scrypt } from "lucia";
import passwordProvider from "../convex/auth";
import {
  hashPassword,
  isPrehashedSecret,
  passwordCrypto,
  toPrehashedSecret,
  verifyPasswordHash,
} from "../convex/lib/passwordProvider";

describe("password provider input validation", () => {
  const { authorize } = (passwordProvider as unknown as {
    options: { authorize: (params: Record<string, unknown>, ctx: object) => Promise<unknown> };
  }).options;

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
