import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

/** Provider id Convex Auth stores password accounts under. */
const PASSWORD_PROVIDER_ID = "password";

/**
 * Reads the stored password hash for an email so the sign-in *action* can verify it.
 *
 * Convex Auth verifies passwords inside the `auth:store` mutation, which has a hard 1s
 * limit; Scrypt can exceed that. Actions have no such limit, so verification happens there
 * (see `convex/lib/passwordProvider.ts`).
 */
export const getPasswordCredential = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", PASSWORD_PROVIDER_ID).eq("providerAccountId", email),
      )
      .unique();
    if (account === null || account.secret === undefined) return null;
    return { accountId: account._id, userId: account.userId, secret: account.secret };
  },
});
