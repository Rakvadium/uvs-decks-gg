import { describe, expect, test } from "bun:test";
import { Scrypt } from "lucia";
import {
  hashPassword,
  isPrehashedSecret,
  passwordCrypto,
  toPrehashedSecret,
  verifyPasswordHash,
} from "../convex/lib/passwordProvider";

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
    const hashedPlain = await passwordCrypto.hashSecret("Passw0rd-test!");
    expect(hashedPlain).not.toBe("Passw0rd-test!");
    expect(await passwordCrypto.verifySecret("Passw0rd-test!", hashedPlain)).toBe(true);
  });
});
