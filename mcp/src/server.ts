import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { CONTENT_TYPES, PlannieError, type Plannie } from './plannie.js';

const STATUSES = ['draft', 'client_review', 'approved', 'scheduled', 'needs_revision', 'published'] as const;

const instructions = (tz: string) => `
Plannie is a content-planning app of a social-media agency. Each client has a plan (calendar) of
posts; the client sees it in a client portal and approves or comments on posts.

Workflow and rules:
- Start with list_clients to get client ids and their video categories, then get_client_plan to
  see what is already planned before adding anything (avoid clashes and duplicates).
- create_posts creates posts as "Koncept" (draft) by default. Drafts are invisible to the client;
  the agency reviews them in Plannie. Only set sendToClient=true or call send_to_client when the
  user explicitly asked to send posts to the client for approval.
- All dates are wall-clock time in ${tz}: "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm". A post with a bare
  date is placed at 09:00. Results use the same format.
- Write titles and descriptions in the client's language (usually Czech). The description is the
  caption that will be published, so write it ready to post (hashtags included if wanted).
- Approved/scheduled/published posts cannot have their content changed by an agent — only moved
  in time. Nothing can be deleted through this server; tell the user to delete in Plannie.
`.trim();

function ok(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

async function run(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return ok(await fn());
  } catch (e) {
    const message = e instanceof PlannieError
      ? e.message
      : `Neočekávaná chyba: ${e instanceof Error ? e.message : String(e)}`;
    if (!(e instanceof PlannieError)) console.error('[plannie-mcp]', e);
    return { isError: true, content: [{ type: 'text', text: message }] };
  }
}

const dateDesc = (tz: string) => `Wall-clock time in ${tz}: "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm".`;

export function createServer(plannie: Plannie, version = '1.0.0'): McpServer {
  const tz = plannie.timeZone;
  const server = new McpServer({ name: 'plannie', version }, { instructions: instructions(tz) });

  const postFields = {
    title: z.string().describe('Short internal name of the post shown in the calendar, e.g. "Vánoční soutěž".'),
    description: z.string().optional().describe('The caption / text to be published. Plain text, line breaks allowed.'),
    postType: z.enum(CONTENT_TYPES).describe('post = text post, image = single image, carousel = multiple images, video, reel.'),
    scheduledAt: z.string().describe(`When it should be published. ${dateDesc(tz)} Bare date = 09:00.`),
    mediaUrls: z.array(z.string()).optional().describe('Links to media (Google Drive, images, videos). http(s) only.'),
    videoCategory: z.string().optional().describe('Video/reel only: id or exact name of one of the client\'s video categories (from list_clients).'),
  };

  server.registerTool('list_clients', {
    title: 'Seznam klientů',
    description: 'List the agency\'s clients with their ids and video categories. Call this first — every other tool needs a clientId.',
    inputSchema: {
      includeInactive: z.boolean().optional().describe('Also include deactivated clients. Default false.'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run(() => plannie.listClients(args)));

  server.registerTool('get_client_plan', {
    title: 'Plán klienta',
    description: 'Get a client\'s planned posts and events in a date range, sorted by date, with status, caption, media and links. Use before adding posts.',
    inputSchema: {
      clientId: z.string(),
      from: z.string().optional().describe(`First day, inclusive. ${dateDesc(tz)} Omit for no lower bound.`),
      to: z.string().optional().describe(`Last day, inclusive. ${dateDesc(tz)} Omit for no upper bound.`),
      status: z.array(z.enum(STATUSES)).optional().describe('Only posts in these statuses (events are then left out).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run(() => plannie.getClientPlan(args)));

  server.registerTool('get_post', {
    title: 'Detail příspěvku',
    description: 'Get one post with its full caption, media, the client\'s proposed caption (if any) and the whole comment thread between agency and client.',
    inputSchema: { postId: z.string() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ postId }) => run(() => plannie.getPost(postId)));

  server.registerTool('create_posts', {
    title: 'Přidat příspěvky do plánu',
    description:
      'Add one or more posts (max 50) to a client\'s plan. They are created as drafts ("Koncept"), invisible to the client, ' +
      'unless sendToClient=true. All posts are validated first; if any is invalid nothing is written. A post with the same ' +
      'title at the same time as an existing one is skipped (safe to retry).',
    inputSchema: {
      clientId: z.string(),
      posts: z.array(z.object(postFields)).min(1).max(50),
      sendToClient: z.boolean().optional().describe('true = status "Ke schválení", the client sees the posts right away. Only when the user asked for it. Default false.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (args) => run(() => plannie.createPosts(args)));

  server.registerTool('update_post', {
    title: 'Upravit příspěvek',
    description:
      'Change fields of an existing post or event; only the fields you send change. Content (title, caption, type, media, category) ' +
      'can be changed only while the post is Koncept / Ke schválení / Vyžaduje úpravu. Approved, scheduled and published posts ' +
      'can only be moved in time. Events accept only title and scheduledAt.',
    inputSchema: {
      postId: z.string(),
      title: postFields.title.optional(),
      description: z.string().optional().describe('New caption (replaces the old one completely).'),
      postType: postFields.postType.optional(),
      scheduledAt: z.string().optional().describe(`New time. ${dateDesc(tz)}`),
      mediaUrls: z.array(z.string()).optional().describe('New full list of media links (replaces the old list).'),
      videoCategory: z.string().nullable().optional().describe('Video category id or name; null removes it.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, ({ postId, ...patch }) => run(() => plannie.updatePost(postId, patch)));

  server.registerTool('send_to_client', {
    title: 'Poslat klientovi ke schválení',
    description:
      'Move posts from "Koncept" or "Vyžaduje úpravu" to "Ke schválení": the client sees them in their portal and can approve ' +
      'or comment. Logged in the agency\'s activity feed. Only use when the user explicitly asked to send to the client.',
    inputSchema: { postIds: z.array(z.string()).min(1) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, ({ postIds }) => run(() => plannie.sendToClient(postIds)));

  server.registerTool('add_event', {
    title: 'Přidat událost',
    description: 'Add an all-day event to a client\'s calendar (e.g. "Black Friday", "Otevření pobočky"). Events are not content — they have no caption or approval.',
    inputSchema: {
      clientId: z.string(),
      name: z.string(),
      date: z.string().describe(`Day of the event. ${dateDesc(tz)} Time is ignored.`),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (args) => run(() => plannie.addEvent(args)));

  server.registerTool('add_comment', {
    title: 'Přidat komentář',
    description:
      'Add a comment to a post as the agency (author "Agency"). If the post is not a draft, the client sees it in their portal — ' +
      'use it e.g. to explain a change or answer the client\'s question.',
    inputSchema: { postId: z.string(), text: z.string() },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, (args) => run(() => plannie.addComment(args)));

  return server;
}
