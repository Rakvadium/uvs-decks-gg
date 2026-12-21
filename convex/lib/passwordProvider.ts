import { Scrypt } from "lucia";

/**
 * Marks a secret that was already hashed in an action. Convex Auth hashes passwords inside
 * the `auth:store` mutation (1s hard limit), so the wrapper hashes first and hands the
 * mutation a value it must store as-is. The marker cannot collide with user input because
 * every user-supplied password is hashed (and prefixed) before it reaches the mutation.
 */
const PREHASHED_PREFIX = "$tcgdecks-prehashed$";

const scrypt = new Scrypt();

/** Same format as Convex Auth's default (lucia Scrypt, `salt:key`), so existing hashes stay valid. */
export async function hashPassword(password: string): Promise<string> {
  return scrypt.hash(password);
}

export async function verifyPasswordHash(hash: string, password: string): Promise<boolean> {
  return scrypt.verify(hash, password);
}

export function toPrehashedSecret(hash: string): string {
  return PREHASHED_PREFIX + hash;
}

export function isPrehashedSecret(secret: string): boolean {
  return secret.startsWith(PREHASHED_PREFIX);
}

/** Crypto for the Convex Auth provider: stores prehashed secrets verbatim, hashes anything else. */
export const passwordCrypto = {
  async hashSecret(secret: string): Promise<string> {
    if (isPrehashedSecret(secret)) return secret.slice(PREHASHED_PREFIX.length);
    return hashPassword(secret);
  },
  async verifySecret(secret: string, hash: string): Promise<boolean> {
    // A duplicate sign-up passes a fresh salted hash to auth:store. It cannot
    // verify the existing password, and running Scrypt here risks a timeout.
    if (isPrehashedSecret(secret)) return false;
    return verifyPasswordHash(hash, secret);
  },
};
