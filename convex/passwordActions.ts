"use node";

import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";

// Match Lucia's Scrypt exactly, including the UTF-8 bytes of the hex salt.
// Node's default 32 MiB memory ceiling leaves no room for Scrypt's overhead.
const options = { N: 16384, r: 16, p: 1, maxmem: 64 * 1024 * 1024 };

function deriveKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, 64, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt);
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPasswordHash(hash: string, password: string): Promise<boolean> {
  if (!/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(hash)) return false;
  const [salt, key] = hash.split(":");
  return timingSafeEqual(await deriveKey(password, salt), Buffer.from(key, "hex"));
}

export const hash = internalAction({
  args: { password: v.string() },
  returns: v.string(),
  handler: (_ctx, args) => hashPassword(args.password),
});

export const verify = internalAction({
  args: { hash: v.string(), password: v.string() },
  returns: v.boolean(),
  handler: (_ctx, args) => verifyPasswordHash(args.hash, args.password),
});
