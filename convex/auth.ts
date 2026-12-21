import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { z } from "zod";
import { internal } from "./_generated/api";
import { rateLimiter } from "./rateLimit";
import {
  hashPassword,
  isPrehashedSecret,
  passwordCrypto,
  toPrehashedSecret,
  verifyPasswordHash,
} from "./lib/passwordProvider";
import { passwordRequirementError } from "./lib/password";
import { isReservedAgentEmail } from "./lib/reservedIdentity";
import { ResendOTPPasswordReset } from "./ResendOTPPasswordReset";
import {
  HANDOFF_PROVIDER_ID,
  isValidHandoffCode,
  isValidHandoffState,
} from "../shared/auth-handoff";
import { isAllowedHandoffOrigin } from "../shared/hosts";
import { hashOAuthSecret, MCP_BRIDGE_PROVIDER_ID } from "../shared/mcp-oauth";
import { validateUsername } from "../shared/username";
import { verifyMcpInternalSecret } from "./lib/mcpInternalAuth";

const SignUpProfileSchema = z.object({
  email: z.string().email("Invalid email format"),
  username: z.string().superRefine((username, ctx) => {
    const message = validateUsername(username);
    if (message) ctx.addIssue({ code: "custom", message });
  }),
});

function normalizeAuthEmail(email: unknown): string {
  if (typeof email !== "string") {
    throw new ConvexError("Invalid email format");
  }
  const normalized = email.trim().toLowerCase();
  const parsed = z.string().email("Invalid email format").safeParse(normalized);
  if (!parsed.success) {
    throw new ConvexError("Invalid email format");
  }
  return parsed.data;
}

function passwordProfile(params: Record<string, unknown>): { email: string } | { email: string; username: string } {
  const email = normalizeAuthEmail(params.email);
  // Runs for every password flow (signUp, signIn, reset, ...).
  if (isReservedAgentEmail(email)) {
    throw new ConvexError("This account cannot use password sign-in.");
  }
  if (params.flow === "signUp") {
    const username =
      typeof params.username === "string" ? params.username.trim() : params.username;
    const parsed = SignUpProfileSchema.safeParse({ email, username });
    if (!parsed.success) {
      throw new ConvexError(parsed.error.issues[0]?.message ?? "Invalid sign-up details");
    }
    return {
      email: parsed.data.email,
      username: parsed.data.username.trim().toLowerCase(),
    };
  }
  return { email };
}

function assertPasswordRequirements(password: string) {
  const message = passwordRequirementError(password);
  if (message) {
    throw new ConvexError(message);
  }
}

const basePasswordProvider = Password({
  profile: passwordProfile,
  validatePasswordRequirements(secret) {
    // Only this inner provider receives values prepared by the action.
    if (!isPrehashedSecret(secret)) assertPasswordRequirements(secret);
  },
  reset: ResendOTPPasswordReset,
  crypto: passwordCrypto,
});

type PasswordOptions = {
  authorize: (
    params: Record<string, unknown>,
    ctx: Parameters<Parameters<typeof ConvexCredentials>[0]["authorize"]>[1],
  ) => Promise<{ userId: Id<"users">; sessionId?: Id<"authSessions"> } | null>;
};

/**
 * Convex Auth hashes and verifies passwords inside its `auth:store` mutation, which Convex
 * hard-limits to 1s of execution; Scrypt can blow past that (production sign-in timed out).
 * Actions have no such limit, so the sign-in action does the Scrypt work itself:
 *  - signIn: look up the stored hash, rate-limit, verify here, return the user.
 *  - signUp / reset-verification: validate, hash here, and hand the mutation a prehashed
 *    value (`passwordCrypto.hashSecret` stores it verbatim).
 * Hash format is unchanged (lucia Scrypt), so existing accounts keep working.
 */
const passwordProvider = (() => {
  const base = basePasswordProvider as unknown as { options: PasswordOptions } & Record<string, unknown>;
  const baseAuthorize = base.options.authorize;

  const authorize: PasswordOptions["authorize"] = async (params, ctx) => {
    const flow = params.flow;

    if (flow === "signIn") {
      const { email } = passwordProfile(params);
      const password = params.password;
      if (typeof password !== "string") {
        throw new Error("Missing `password` param for `signIn` flow");
      }
      const credential = await ctx.runQuery(internal.authPassword.getPasswordCredential, { email });
      if (credential === null) {
        throw new Error("Invalid credentials");
      }
      const key = String(credential.accountId);
      const limit = await rateLimiter.check(ctx, "passwordSignInFailure", { key });
      if (!limit.ok) {
        throw new Error("Invalid credentials");
      }
      if (!(await verifyPasswordHash(credential.secret, password.normalize("NFKC")))) {
        await rateLimiter.limit(ctx, "passwordSignInFailure", { key });
        throw new Error("Invalid credentials");
      }
      await rateLimiter.reset(ctx, "passwordSignInFailure", { key });
      return { userId: credential.userId };
    }

    const field = flow === "signUp" ? "password" : flow === "reset-verification" ? "newPassword" : null;
    if (field !== null) {
      const plain = params[field];
      if (typeof plain !== "string") throw new ConvexError("Password is required.");
      assertPasswordRequirements(plain);
      const hashed = toPrehashedSecret(await hashPassword(plain));
      return baseAuthorize({ ...params, [field]: hashed }, ctx);
    }
    return baseAuthorize(params, ctx);
  };

  return { ...base, options: { ...base.options, authorize } } as unknown as typeof basePasswordProvider;
})();

export default passwordProvider;

/** Redeems a one-time code minted on the apex (convex/authHandoff.ts). */
const handoffProvider = ConvexCredentials({
  id: HANDOFF_PROVIDER_ID,
  authorize: async (params, ctx) => {
    const { code, origin, state } = params;
    if (!isValidHandoffCode(code) || typeof origin !== "string" || !isAllowedHandoffOrigin(origin)) {
      return null;
    }
    if (state !== undefined && !isValidHandoffState(state)) {
      return null;
    }
    const userId = await ctx.runMutation(internal.authHandoff.consume, { code, origin, state });
    return userId ? { userId } : null;
  },
});

/**
 * Server-only bridge for the remote MCP server (`src/app/api/mcp`): validates
 * `MCP_INTERNAL_SECRET` + a live OAuth access token and mints a short-lived Convex Auth JWT
 * for that user so MCP tool calls inherit all native `getAuthUserId(ctx)` permission checks.
 */
const mcpBridgeProvider = ConvexCredentials({
  id: MCP_BRIDGE_PROVIDER_ID,
  authorize: async (params, ctx) => {
    const { accessToken, secret } = params;
    if (!verifyMcpInternalSecret(secret) || typeof accessToken !== "string" || !accessToken) {
      return null;
    }
    const accessTokenHash = await hashOAuthSecret(accessToken);
    const userId = await ctx.runQuery(internal.mcpOAuth.verifyAccessTokenForBridge, {
      accessTokenHash,
    });
    return userId ? { userId } : null;
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [passwordProvider, handoffProvider, mcpBridgeProvider],
});
