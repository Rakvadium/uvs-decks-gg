import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { registerGatedTool, type McpRequestContext } from "../types";

const teamRoleSchema = z.enum([
  "captain",
  "co_captain",
  "architect",
  "analyst",
  "scout",
  "pilot",
]);

export function registerTeamTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "list_my_teams",
    title: "List My Teams",
    description: "Lists the signed-in user's team membership(s).",
    tier: "free",
    inputSchema: {},
    handler: async (_args, { convex }) => {
      const teams = await convex.query(api.teams.permissions.listMyTeams, {});
      return { count: teams.length, teams };
    },
  });

  registerGatedTool(server, ctx, {
    name: "get_team_hub",
    title: "Get Team Hub Overview",
    description:
      "Fetches a complete overview of a team: team settings, your hub capabilities/permissions, active member roster, pinned announcements, upcoming events, and team decks.",
    tier: "free",
    inputSchema: {
      teamId: z.string().min(1).describe("Team ID."),
    },
    handler: async (args, { convex }) => {
      const teamId = args.teamId as Id<"teams">;
      const [team, capabilities, members, pinnedAnnouncements, events, decks] =
        await Promise.all([
          convex.query(api.teams.permissions.getTeam, { teamId }),
          convex.query(api.teams.hub.getHubCapabilities, { teamId }),
          convex.query(api.teams.members.listForHub, { teamId }),
          convex.query(api.teams.announcements.listPinned, { teamId }),
          convex.query(api.teams.events.listForHub, { teamId, limit: 50 }),
          convex.query(api.teams.teamDecks.listForHub, { teamId, collaboration: "all" }),
        ]);

      if (!team) {
        throw new Error(`Team not found or not accessible: ${args.teamId}`);
      }

      return {
        team,
        capabilities,
        members,
        pinnedAnnouncements,
        events,
        decks,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_team_announcements",
    title: "List Team Announcements",
    description: "Lists pinned and unpinned announcements for a team you belong to.",
    tier: "free",
    inputSchema: {
      teamId: z.string().min(1),
      limit: z.number().int().min(1).max(50).optional(),
      cursor: z.string().nullable().optional(),
    },
    handler: async (args, { convex }) => {
      const teamId = args.teamId as Id<"teams">;
      const [pinned, unpinned] = await Promise.all([
        convex.query(api.teams.announcements.listPinned, { teamId }),
        convex.query(api.teams.announcements.listUnpinnedPage, {
          teamId,
          paginationOpts: { numItems: args.limit ?? 20, cursor: args.cursor ?? null },
        }),
      ]);
      return {
        pinned: pinned ?? [],
        unpinned: unpinned.page,
        isDone: unpinned.isDone,
        continueCursor: unpinned.continueCursor,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_team_events",
    title: "List Team Events",
    description: "Lists scheduled calendar events for a team you belong to.",
    tier: "free",
    inputSchema: {
      teamId: z.string().min(1),
      limit: z.number().int().min(1).max(200).optional(),
    },
    handler: async (args, { convex }) => {
      const events = await convex.query(api.teams.events.listForHub, {
        teamId: args.teamId as Id<"teams">,
        limit: args.limit ?? 100,
      });
      if (events === null) {
        throw new Error(`Team not found or not accessible: ${args.teamId}`);
      }
      return { count: events.length, events };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_team_chat",
    title: "Read Team Chat History",
    description: "Reads recent team chat messages with pagination.",
    tier: "free",
    inputSchema: {
      teamId: z.string().min(1),
      limit: z.number().int().min(1).max(50).optional(),
      cursor: z.string().nullable().optional(),
    },
    handler: async (args, { convex }) => {
      const page = await convex.query(api.teams.chat.listPage, {
        teamId: args.teamId as Id<"teams">,
        paginationOpts: { numItems: args.limit ?? 30, cursor: args.cursor ?? null },
      });
      return {
        messages: page.page,
        isDone: page.isDone,
        continueCursor: page.continueCursor,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_team",
    title: "Manage Team Settings & Roles",
    description:
      "Creates a new team, updates team settings (name/slug/description), changes a member's role, or dissolves a team (captain only). Requires Pro subscription.",
    tier: "pro",
    annotations: { destructiveHint: true },
    inputSchema: {
      action: z.enum(["create", "update_settings", "update_member_role", "dissolve"]),
      teamId: z.string().optional().describe("Required for update_settings, update_member_role, dissolve."),
      name: z.string().min(1).max(120).optional(),
      slug: z.string().nullable().optional(),
      description: z.string().max(2000).nullable().optional(),
      memberUserId: z.string().optional().describe("Target member userId for update_member_role."),
      role: teamRoleSchema.optional().describe("New role for update_member_role."),
    },
    handler: async (args, { convex }) => {
      if (args.action === "create") {
        if (!args.name?.trim()) throw new Error("name is required to create a team.");
        const teamId = await convex.mutation(api.teams.permissions.create, {
          name: args.name.trim(),
          slug: args.slug ?? undefined,
          description: args.description ?? undefined,
        });
        return { ok: true, action: "create", teamId };
      }

      if (!args.teamId) throw new Error("teamId is required for this action.");
      const teamId = args.teamId as Id<"teams">;

      if (args.action === "update_settings") {
        await convex.mutation(api.teams.permissions.updateSettings, {
          teamId,
          name: args.name,
          slug: args.slug,
          description: args.description,
        });
        return { ok: true, action: "update_settings", teamId };
      }

      if (args.action === "update_member_role") {
        if (!args.memberUserId || !args.role) {
          throw new Error("memberUserId and role are required for update_member_role.");
        }
        await convex.mutation(api.teams.members.updateMemberRole, {
          teamId,
          userId: args.memberUserId as Id<"users">,
          role: args.role,
        });
        return { ok: true, action: "update_member_role", teamId, memberUserId: args.memberUserId, role: args.role };
      }

      await convex.mutation(api.teams.permissions.dissolve, { teamId });
      return { ok: true, action: "dissolve", teamId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_team_invites",
    title: "Manage Team Invites",
    description:
      "Inspects an invite token, creates a new team invite link token, revokes a pending invite, or accepts/declines an invite. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      action: z.enum(["inspect", "create", "revoke", "accept", "decline"]),
      teamId: z.string().optional().describe('Required when action is "create".'),
      role: teamRoleSchema.optional().describe('Optional role when action is "create".'),
      expiresAt: z.number().optional().describe("Optional expiry timestamp (ms) when creating an invite."),
      inviteId: z.string().optional().describe('Required when action is "revoke".'),
      token: z.string().optional().describe('Required for "inspect", "accept", or "decline".'),
      leaveCurrentTeamConfirmed: z
        .boolean()
        .optional()
        .describe('Set true when accepting an invite while already in another team.'),
    },
    handler: async (args, { convex }) => {
      if (args.action === "inspect") {
        if (!args.token) throw new Error("token is required for inspect.");
        const details = await convex.query(api.teams.invites.getInviteDetails, {
          token: args.token,
        });
        return { details };
      }
      if (args.action === "create") {
        if (!args.teamId) throw new Error("teamId is required to create an invite.");
        const res = await convex.mutation(api.teams.invites.createInvite, {
          teamId: args.teamId as Id<"teams">,
          role: args.role,
          expiresAt: args.expiresAt,
        });
        return { ok: true, action: "create", token: res.token };
      }
      if (args.action === "revoke") {
        if (!args.inviteId) throw new Error("inviteId is required to revoke an invite.");
        await convex.mutation(api.teams.invites.revokeInvite, {
          inviteId: args.inviteId as Id<"teamInvites">,
        });
        return { ok: true, action: "revoke", inviteId: args.inviteId };
      }
      if (!args.token) throw new Error("token is required.");
      if (args.action === "accept") {
        const res = await convex.mutation(api.teams.invites.acceptInvite, {
          token: args.token,
          leaveCurrentTeamConfirmed: args.leaveCurrentTeamConfirmed,
        });
        return { ok: true, action: "accept", teamId: res.teamId };
      }
      await convex.mutation(api.teams.invites.declineInvite, { token: args.token });
      return { ok: true, action: "decline" };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_team_announcement",
    title: "Create, Edit, Pin, or Delete Team Announcement",
    description:
      "Creates, updates (including pinning/unpinning), or deletes a team announcement. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      action: z.enum(["create", "update", "delete"]),
      teamId: z.string().optional().describe('Required when action is "create".'),
      announcementId: z.string().optional().describe('Required when action is "update" or "delete".'),
      title: z.string().min(1).max(200).optional(),
      body: z.string().min(1).max(10000).optional(),
      pinned: z.boolean().optional(),
    },
    handler: async (args, { convex }) => {
      if (args.action === "create") {
        if (!args.teamId || !args.title || !args.body) {
          throw new Error("teamId, title, and body are required to create an announcement.");
        }
        const announcementId = await convex.mutation(api.teams.announcements.create, {
          teamId: args.teamId as Id<"teams">,
          title: args.title,
          body: args.body,
        });
        if (args.pinned) {
          await convex.mutation(api.teams.announcements.update, {
            announcementId,
            pinned: true,
          });
        }
        return { ok: true, action: "create", announcementId };
      }
      if (!args.announcementId) throw new Error("announcementId is required.");
      const announcementId = args.announcementId as Id<"teamAnnouncements">;
      if (args.action === "update") {
        await convex.mutation(api.teams.announcements.update, {
          announcementId,
          title: args.title,
          body: args.body,
          pinned: args.pinned,
        });
        return { ok: true, action: "update", announcementId };
      }
      await convex.mutation(api.teams.announcements.remove, { announcementId });
      return { ok: true, action: "delete", announcementId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_team_event",
    title: "Create, Edit, or Delete Team Event",
    description: "Creates, edits, or deletes a team calendar event. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      action: z.enum(["create", "update", "delete"]),
      teamId: z.string().optional().describe('Required when action is "create".'),
      eventId: z.string().optional().describe('Required when action is "update" or "delete".'),
      title: z.string().min(1).max(200).optional(),
      description: z.string().max(4000).nullable().optional(),
      startsAt: z.number().optional().describe("Event start timestamp in epoch milliseconds."),
      endsAt: z.number().nullable().optional().describe("Optional end timestamp in epoch milliseconds."),
    },
    handler: async (args, { convex }) => {
      if (args.action === "create") {
        if (!args.teamId || !args.title || args.startsAt === undefined) {
          throw new Error("teamId, title, and startsAt are required to create a team event.");
        }
        const eventId = await convex.mutation(api.teams.events.create, {
          teamId: args.teamId as Id<"teams">,
          title: args.title,
          description: args.description ?? undefined,
          startsAt: args.startsAt,
          endsAt: args.endsAt ?? undefined,
        });
        return { ok: true, action: "create", eventId };
      }
      if (!args.eventId) throw new Error("eventId is required.");
      const eventId = args.eventId as Id<"teamEvents">;
      if (args.action === "update") {
        await convex.mutation(api.teams.events.update, {
          eventId,
          title: args.title,
          description: args.description,
          startsAt: args.startsAt,
          endsAt: args.endsAt,
        });
        return { ok: true, action: "update", eventId };
      }
      await convex.mutation(api.teams.events.remove, { eventId });
      return { ok: true, action: "delete", eventId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "send_team_chat_message",
    title: "Send Team Chat Message",
    description:
      "Posts a message to a team's chat through TCGDecks.gg's publish moderation pipeline. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      teamId: z.string().min(1),
      body: z.string().min(1).max(8000),
    },
    handler: async (args, { convex }) => {
      const messageId = await convex.action(api.publishTeamChatMessage.submitTeamChatMessage, {
        teamId: args.teamId as Id<"teams">,
        body: args.body,
      });
      return { ok: true, messageId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_team_chat_message",
    title: "Edit or Delete Team Chat Message",
    description:
      "Edits your own team chat message or deletes a message (author or team chat moderator). Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      action: z.enum(["edit", "delete"]),
      messageId: z.string().min(1),
      body: z.string().min(1).max(8000).optional().describe('Required when action is "edit".'),
    },
    handler: async (args, { convex }) => {
      const messageId = args.messageId as Id<"teamChatMessages">;
      if (args.action === "edit") {
        if (!args.body) throw new Error('body is required when action is "edit".');
        await convex.mutation(api.teams.chat.updateMessage, { messageId, body: args.body });
        return { ok: true, action: "edit", messageId };
      }
      await convex.mutation(api.teams.chat.deleteMessage, { messageId });
      return { ok: true, action: "delete", messageId };
    },
  });
}
