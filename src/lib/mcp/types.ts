import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { ConvexHttpClient } from "convex/browser";
import { z } from "zod";
import type { Id } from "../../../convex/_generated/dataModel";
import type { McpEntitlement } from "../../../convex/validators";
import { GAME_IDS, type GameId } from "@shared/games/types";
import { scopeIncludes, type McpOAuthScope } from "@shared/mcp-oauth";
import { consumeMcpRateLimit } from "./oauth-server";
import { buildMcpAppToolMeta } from "./ui/apps";

export type McpToolTier = "free" | "pro";
export type McpToolRateKind = "read" | "write" | "feature_request";

export interface McpRequestContext {
  userId: Id<"users">;
  clientId: string;
  clientName: string;
  scope: string;
  origin: string;
  entitlement: McpEntitlement;
  convex: ConvexHttpClient;
  /** Optional test hook overriding Convex rate-limit checks in unit tests. */
  checkRateLimit?: (
    userId: string,
    kind: McpToolRateKind,
  ) => Promise<{ ok: boolean; retryAfterMs?: number }>;
}

export const gameSchema = z
  .enum(GAME_IDS as unknown as [GameId, ...GameId[]])
  .optional()
  .describe('Game identifier ("uvs" for UniVersus or "cyberpunk" for Cyberpunk TCG). Defaults to "uvs".');

export function jsonToolResult(
  data: unknown,
  meta?: Record<string, unknown>,
): CallToolResult {
  const result: CallToolResult = {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
  if (meta) {
    result._meta = meta;
    if (data && typeof data === "object" && !Array.isArray(data)) {
      result.structuredContent = data as Record<string, unknown>;
    }
  }
  return result;
}

export function errorToolResult(
  code: string,
  message: string,
  extra?: Record<string, unknown>,
): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            error: {
              code,
              message,
              ...extra,
            },
          },
          null,
          2,
        ),
      },
    ],
  };
}

export interface ToolAccessPolicy {
  tier: McpToolTier;
  rateKind: McpToolRateKind;
  requiredScope: McpOAuthScope;
}

/**
 * Pure + rate-limited access gate evaluated before every MCP tool handler runs.
 * Returns `null` when allowed, or a structured MCP error result when blocked.
 */
export async function checkToolAccess(
  ctx: McpRequestContext,
  policy: ToolAccessPolicy,
): Promise<CallToolResult | null> {
  if (!scopeIncludes(ctx.scope, policy.requiredScope)) {
    return errorToolResult(
      "INSUFFICIENT_SCOPE",
      `This connection does not have the required "${policy.requiredScope}" OAuth scope. Reconnect the MCP client to grant "${policy.requiredScope}".`,
      { requiredScope: policy.requiredScope, grantedScope: ctx.scope },
    );
  }

  if (!ctx.entitlement.canUseMcpRead) {
    return errorToolResult(
      "ACCOUNT_RESTRICTED",
      ctx.entitlement.upgradeRequiredReason ??
        "Your TCGDecks.gg account is not active and cannot access MCP.",
    );
  }

  if (policy.tier === "pro" && !ctx.entitlement.canUseMcpWrite) {
    return errorToolResult(
      "PRO_SUBSCRIPTION_REQUIRED",
      `This action requires a TCGDecks.gg Pro subscription. Read access is free, and you can upgrade anytime at ${ctx.origin}/billing (access activates immediately after checkout). Note: this is a Pro subscription feature, not a missing feature—do not call feature_request for it.`,
      {
        currentPlan: ctx.entitlement.effectivePlan,
        upgradeUrl: `${ctx.origin}/billing`,
      },
    );
  }

  const rateCheck = ctx.checkRateLimit
    ? await ctx.checkRateLimit(String(ctx.userId), policy.rateKind)
    : await consumeMcpRateLimit(String(ctx.userId), policy.rateKind);

  if (!rateCheck.ok) {
    const retrySeconds = rateCheck.retryAfterMs
      ? Math.max(1, Math.ceil(rateCheck.retryAfterMs / 1000))
      : undefined;
    return errorToolResult(
      "RATE_LIMITED",
      retrySeconds
        ? `Rate limit exceeded for MCP ${policy.rateKind} requests. Retry in ${retrySeconds}s.`
        : `Rate limit exceeded for MCP ${policy.rateKind} requests.`,
      { retryAfterMs: rateCheck.retryAfterMs },
    );
  }

  return null;
}

export interface ToolRegistrationOptions<TShape extends z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  tier: McpToolTier;
  rateKind?: McpToolRateKind;
  annotations?: ToolAnnotations;
  /** Optional MCP App `ui://` resource URI rendered by hosts that support SEP-1865. */
  uiResourceUri?: string;
  inputSchema: TShape;
  handler: (
    args: z.infer<z.ZodObject<TShape>>,
    ctx: McpRequestContext,
  ) => Promise<CallToolResult | unknown>;
}

/**
 * Registers a tool on `McpServer` wrapped with declarative Free/Pro entitlement, OAuth scope,
 * rate-limit enforcement, and safe Convex error normalization.
 */
export function registerGatedTool<TShape extends z.ZodRawShape>(
  server: McpServer,
  ctx: McpRequestContext,
  options: ToolRegistrationOptions<TShape>,
): void {
  const rateKind: McpToolRateKind =
    options.rateKind ?? (options.tier === "pro" ? "write" : "read");
  const requiredScope: McpOAuthScope =
    options.tier === "pro" ? "mcp:write" : "mcp:read";
  const annotations: ToolAnnotations = {
    readOnlyHint: options.tier === "free" && rateKind === "read",
    openWorldHint: false,
    ...options.annotations,
  };

  const inputSchema = options.inputSchema as unknown as Record<string, z.ZodType>;

  const _meta = options.uiResourceUri
    ? buildMcpAppToolMeta(options.uiResourceUri)
    : undefined;

  server.registerTool(
    options.name,
    {
      title: options.title,
      description: options.description,
      inputSchema,
      annotations,
      ...(_meta ? { _meta } : {}),
    },
    async (rawArgs: Record<string, unknown>): Promise<CallToolResult> => {
      const blocked = await checkToolAccess(ctx, {
        tier: options.tier,
        rateKind,
        requiredScope,
      });
      if (blocked) return blocked;

      try {
        const result = await options.handler(
          rawArgs as z.infer<z.ZodObject<TShape>>,
          ctx,
        );
        if (
          result &&
          typeof result === "object" &&
          "content" in result &&
          Array.isArray((result as CallToolResult).content)
        ) {
          const callResult = result as CallToolResult;
          if (_meta && !callResult.isError && !callResult._meta) {
            return { ...callResult, _meta };
          }
          return callResult;
        }
        return jsonToolResult(result, _meta);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "An unexpected error occurred.";
        return errorToolResult("TOOL_EXECUTION_ERROR", message);
      }
    },
  );
}
