import { httpRouter } from "convex/server";
import { auth } from "./auth";
import {
  createDrafts,
  draftUploadUrl,
  linkCardFaces,
  rebuildCatalogAggregates,
  upsertCardsBatch,
  upsertSet,
} from "./adminHttp";
import { uploadCardImage } from "./adminCardImagesHttp";
import { stripeWebhook } from "./billingHttp";
import {
  mcpConsumeRateLimit,
  oauthRevokeToken,
  oauthTokenExchange,
  oauthVerifyAccessToken,
  registerOAuthClient,
} from "./mcpOAuthHttp";

const http = httpRouter();

auth.addHttpRoutes(http);

http.route({
  path: "/billing/stripe-webhook",
  method: "POST",
  handler: stripeWebhook,
});
http.route({
  path: "/mcp-internal/oauth/register",
  method: "POST",
  handler: registerOAuthClient,
});
http.route({
  path: "/mcp-internal/oauth/token",
  method: "POST",
  handler: oauthTokenExchange,
});
http.route({
  path: "/mcp-internal/oauth/revoke",
  method: "POST",
  handler: oauthRevokeToken,
});
http.route({
  path: "/mcp-internal/oauth/verify",
  method: "POST",
  handler: oauthVerifyAccessToken,
});
http.route({
  path: "/mcp-internal/rate-limit",
  method: "POST",
  handler: mcpConsumeRateLimit,
});

http.route({ path: "/admin/upsert-set", method: "POST", handler: upsertSet });
http.route({
  path: "/admin/upsert-cards-batch",
  method: "POST",
  handler: upsertCardsBatch,
});
http.route({
  path: "/admin/link-card-faces",
  method: "POST",
  handler: linkCardFaces,
});
http.route({
  path: "/admin/draft-upload-url",
  method: "POST",
  handler: draftUploadUrl,
});
http.route({
  path: "/admin/create-drafts",
  method: "POST",
  handler: createDrafts,
});
http.route({
  path: "/admin/rebuild-catalog-aggregates",
  method: "POST",
  handler: rebuildCatalogAggregates,
});
http.route({
  path: "/admin/upload-card-image",
  method: "POST",
  handler: uploadCardImage,
});

export default http;
