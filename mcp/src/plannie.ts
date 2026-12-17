import type { Firestore, DocumentData } from 'firebase-admin/firestore';
import { DateInputError, formatLocal, parseDateInput, weekdayCs } from './dates.js';

/* ------------------------------------------------------------------------------------------------
 * Mirrors src/types.ts of the Plannie app. Every write below produces exactly the document shape
 * the app's own modals write (AddPostModal, AddEventModal, PostModal), so agent-made items look
 * and behave like hand-made ones.
 * ---------------------------------------------------------------------------------------------- */

export const CONTENT_TYPES = ['post', 'image', 'carousel', 'video', 'reel'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
type PostType = ContentType | 'event';
type Status = 'draft' | 'client_review' | 'approved' | 'scheduled' | 'needs_revision' | 'published';

const STATUS_LABEL: Record<Status, string> = {
  draft: 'Koncept',
  client_review: 'Ke schválení',
  approved: 'Schváleno',
  scheduled: 'Plánováno',
  needs_revision: 'Vyžaduje úpravu',
  published: 'Publikováno',
};

const TYPE_LABEL: Record<PostType, string> = {
  post: 'Příspěvek', image: 'Obrázek', carousel: 'Carousel', video: 'Video', reel: 'Reel', event: 'Událost',
};

/** Statuses in which the agent may still change what the client reads. */
const CONTENT_EDITABLE: Status[] = ['draft', 'client_review', 'needs_revision'];
/** Statuses from which "send to client" makes sense. */
const SENDABLE: Status[] = ['draft', 'needs_revision'];

const MAX_POSTS_PER_CALL = 50;
const AGENCY_AUTHOR_NAME = 'Agency'; // same name PostModal writes for admin comments

export interface PlannieConfig {
  timeZone: string;
  /** e.g. "https://plannie.example.cz" — enables portal / calendar links in results. */
  appUrl?: string;
}

/** An error whose message is meant for the agent (and is safe to show). */
export class PlannieError extends Error {}

interface ClientDoc {
  id: string;
  name: string;
  shareableLinkId?: string;
  isActive?: boolean;
  videoCategories?: { id: string; name: string; color: string }[];
}

interface PostDoc {
  id: string;
  clientId: string;
  title: string;
  description: string;
  postType: PostType;
  status: Status;
  scheduledDate: number;
  mediaUrls: string[];
  updatedAt: number;
  requiresAction?: boolean;
  pendingDescription?: string | null;
  videoCategoryId?: string | null;
  createdVia?: string;
}

export interface NewPostInput {
  title: string;
  description?: string;
  postType: ContentType;
  scheduledAt: string;
  mediaUrls?: string[];
  videoCategory?: string;
}

export interface PostPatch {
  title?: string;
  description?: string;
  postType?: ContentType;
  scheduledAt?: string;
  mediaUrls?: string[];
  videoCategory?: string | null;
}

const isVideoType = (t: PostType) => t === 'video' || t === 'reel';

function cleanTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new PlannieError('Titulek nesmí být prázdný.');
  if (t.length > 200) throw new PlannieError(`Titulek je moc dlouhý (${t.length} znaků, max 200).`);
  return t;
}

function cleanUrls(urls: string[] | undefined): string[] {
  const out = (urls ?? []).map((u) => u.trim()).filter(Boolean);
  for (const u of out) {
    if (!/^https?:\/\/\S+$/i.test(u)) throw new PlannieError(`"${u}" není platná http(s) adresa.`);
  }
  return out;
}

export function createPlannie(db: Firestore, config: PlannieConfig) {
  const tz = config.timeZone;
  const appUrl = config.appUrl?.replace(/\/+$/, '');

  const parseDate = (input: string, startOfDay = false) => {
    try {
      return parseDateInput(input, tz, { startOfDay });
    } catch (e) {
      if (e instanceof DateInputError) throw new PlannieError(e.message);
      throw e;
    }
  };

  const portalUrl = (c: ClientDoc) =>
    appUrl && c.shareableLinkId ? `${appUrl}/client/${c.shareableLinkId}` : undefined;
  const postLinks = (c: ClientDoc, postId: string) => appUrl ? {
    adminCalendarUrl: `${appUrl}/kalendar/${c.id}`,
    clientUrl: c.shareableLinkId ? `${appUrl}/client/${c.shareableLinkId}?post=${encodeURIComponent(postId)}` : undefined,
  } : {};

  async function getClient(clientId: string): Promise<ClientDoc> {
    const snap = await db.collection('clients').doc(clientId).get();
    if (!snap.exists) throw new PlannieError(`Klient "${clientId}" neexistuje. Zavolej list_clients pro platná ID.`);
    return { id: snap.id, ...(snap.data() as DocumentData) } as ClientDoc;
  }

  async function getPostDoc(postId: string): Promise<PostDoc> {
    const snap = await db.collection('posts').doc(postId).get();
    if (!snap.exists) throw new PlannieError(`Příspěvek "${postId}" neexistuje.`);
    return { id: snap.id, ...(snap.data() as DocumentData) } as PostDoc;
  }

  async function clientPosts(clientId: string): Promise<PostDoc[]> {
    // Single-field equality, same query the app uses — needs no composite index.
    const snap = await db.collection('posts').where('clientId', '==', clientId).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PostDoc);
  }

  /** Accepts a category id or its name (case-insensitive). */
  function resolveCategory(client: ClientDoc, value: string): string {
    const cats = client.videoCategories ?? [];
    const v = value.trim().toLowerCase();
    const hit = cats.find((c) => c.id === value) ?? cats.find((c) => c.name.trim().toLowerCase() === v);
    if (!hit) {
      const names = cats.map((c) => `"${c.name}"`).join(', ') || '(klient nemá žádné kategorie)';
      throw new PlannieError(`Kategorie videa "${value}" u klienta ${client.name} neexistuje. Dostupné: ${names}.`);
    }
    return hit.id;
  }

  function present(p: PostDoc, client?: ClientDoc) {
    const cat = p.videoCategoryId
      ? client?.videoCategories?.find((c) => c.id === p.videoCategoryId)?.name ?? null
      : null;
    const isEvent = p.postType === 'event';
    return {
      id: p.id,
      title: p.title,
      description: p.description ?? '',
      postType: p.postType,
      typeLabel: TYPE_LABEL[p.postType] ?? p.postType,
      status: isEvent ? undefined : p.status,
      statusLabel: isEvent ? undefined : STATUS_LABEL[p.status] ?? p.status,
      scheduledAt: formatLocal(p.scheduledDate, tz),
      weekday: weekdayCs(p.scheduledDate, tz),
      mediaUrls: p.mediaUrls ?? [],
      ...(isVideoType(p.postType) ? { videoCategory: cat } : {}),
      visibleToClient: p.status !== 'draft',
      ...(p.requiresAction ? { requiresAction: true } : {}),
      ...(p.pendingDescription ? { clientProposedDescription: p.pendingDescription } : {}),
      ...(p.createdVia ? { createdVia: p.createdVia } : {}),
      ...(client ? postLinks(client, p.id) : {}),
    };
  }

  async function logSentToClient(client: ClientDoc, post: PostDoc, now: number) {
    // Same entry PostModal.handleSendToClient writes; agency-made events are born read.
    await db.collection('activity').add({
      clientId: client.id,
      clientName: client.name,
      postId: post.id,
      postTitle: post.title,
      type: 'sent_to_client',
      actor: 'agency',
      createdAt: now,
      readAt: now,
    });
  }

  return {
    timeZone: tz,

    async listClients(opts: { includeInactive?: boolean } = {}) {
      const snap = await db.collection('clients').get();
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ClientDoc)
        .filter((c) => opts.includeInactive || c.isActive !== false)
        .sort((a, b) => a.name.localeCompare(b.name, 'cs'))
        .map((c) => ({
          id: c.id,
          name: c.name,
          isActive: c.isActive !== false,
          videoCategories: (c.videoCategories ?? []).map(({ id, name }) => ({ id, name })),
          ...(portalUrl(c) ? { portalUrl: portalUrl(c) } : {}),
        }));
    },

    async getClientPlan(args: { clientId: string; from?: string; to?: string; status?: Status[] }) {
      const client = await getClient(args.clientId);
      const from = args.from ? parseDate(args.from, true) : -Infinity;
      // "to" is inclusive of the whole day.
      const to = args.to ? parseDate(args.to, true) + 24 * 3600 * 1000 : Infinity;
      if (from >= to) throw new PlannieError('"from" musí být dřív než "to".');
      const posts = (await clientPosts(client.id))
        .filter((p) => p.scheduledDate >= from && p.scheduledDate < to)
        .filter((p) => !args.status?.length || (p.postType !== 'event' && args.status.includes(p.status)))
        .sort((a, b) => a.scheduledDate - b.scheduledDate);
      return {
        client: { id: client.id, name: client.name },
        timeZone: tz,
        count: posts.length,
        items: posts.map((p) => present(p, client)),
      };
    },

    async getPost(postId: string) {
      const post = await getPostDoc(postId);
      const client = await getClient(post.clientId);
      const snap = await db.collection('comments').where('postId', '==', postId).get();
      const comments = snap.docs
        .map((d) => d.data())
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((c) => ({
          author: c.authorType === 'admin' ? 'agentura' : `klient (${c.authorName})`,
          text: c.text,
          at: formatLocal(c.createdAt, tz),
          resolved: Boolean(c.resolvedAt),
        }));
      return { ...present(post, client), client: { id: client.id, name: client.name }, comments };
    },

    async createPosts(args: { clientId: string; posts: NewPostInput[]; sendToClient?: boolean }) {
      if (!args.posts.length) throw new PlannieError('Seznam příspěvků je prázdný.');
      if (args.posts.length > MAX_POSTS_PER_CALL) {
        throw new PlannieError(`Najednou lze vytvořit max ${MAX_POSTS_PER_CALL} příspěvků (posíláš ${args.posts.length}). Rozděl to.`);
      }
      const client = await getClient(args.clientId);
      const now = Date.now();
      const status: Status = args.sendToClient ? 'client_review' : 'draft';

      // Validate everything before writing anything — a half-written batch is worse than none.
      const prepared = args.posts.map((input, i) => {
        try {
          const postType = input.postType;
          if (!CONTENT_TYPES.includes(postType)) throw new PlannieError(`Neznámý typ "${postType}".`);
          const scheduledDate = parseDate(input.scheduledAt);
          const doc: Omit<PostDoc, 'id'> = {
            clientId: client.id,
            title: cleanTitle(input.title),
            description: (input.description ?? '').trim(),
            postType,
            mediaUrls: cleanUrls(input.mediaUrls),
            status,
            scheduledDate,
            updatedAt: now,
            createdVia: 'mcp',
          };
          if (input.videoCategory) {
            if (!isVideoType(postType)) throw new PlannieError('Kategorii videa lze nastavit jen u typu video nebo reel.');
            doc.videoCategoryId = resolveCategory(client, input.videoCategory);
          }
          return doc;
        } catch (e) {
          if (e instanceof PlannieError) throw new PlannieError(`Příspěvek #${i + 1} („${input.title}"): ${e.message}`);
          throw e;
        }
      });

      // Agents retry. Same title at the same minute for the same client = the same post.
      const existing = await clientPosts(client.id);
      const key = (title: string, ms: number) => `${title.toLowerCase()}|${ms}`;
      const seen = new Map(existing.map((p) => [key(p.title, p.scheduledDate), p]));

      const batch = db.batch();
      const created: PostDoc[] = [];
      const skipped: { title: string; scheduledAt: string; existingId: string; reason: string }[] = [];
      for (const doc of prepared) {
        const k = key(doc.title, doc.scheduledDate);
        const dup = seen.get(k);
        if (dup) {
          skipped.push({ title: doc.title, scheduledAt: formatLocal(doc.scheduledDate, tz), existingId: dup.id, reason: 'Stejný příspěvek (titulek + čas) už v plánu je.' });
          continue;
        }
        const ref = db.collection('posts').doc();
        batch.set(ref, doc);
        const full = { id: ref.id, ...doc };
        created.push(full);
        seen.set(k, full);
      }
      if (created.length) await batch.commit();
      if (status === 'client_review') {
        for (const p of created) await logSentToClient(client, p, now);
      }

      const warnings = created
        .filter((p) => p.scheduledDate < now)
        .map((p) => `„${p.title}" má datum v minulosti (${formatLocal(p.scheduledDate, tz)}).`);
      return {
        client: { id: client.id, name: client.name },
        status: STATUS_LABEL[status],
        visibleToClient: status !== 'draft',
        created: created.map((p) => present(p, client)),
        ...(skipped.length ? { skipped } : {}),
        ...(warnings.length ? { warnings } : {}),
      };
    },

    async updatePost(postId: string, patch: PostPatch) {
      const post = await getPostDoc(postId);
      const client = await getClient(post.clientId);
      const isEvent = post.postType === 'event';
      const contentKeys = (['title', 'description', 'postType', 'mediaUrls', 'videoCategory'] as const)
        .filter((k) => patch[k] !== undefined);
      if (!contentKeys.length && patch.scheduledAt === undefined) {
        throw new PlannieError('Není co měnit — pošli aspoň jedno pole.');
      }

      if (isEvent) {
        const bad = contentKeys.filter((k) => k !== 'title');
        if (bad.length) throw new PlannieError(`U události lze měnit jen title a scheduledAt (posláno: ${bad.join(', ')}).`);
      } else if (contentKeys.length && !CONTENT_EDITABLE.includes(post.status)) {
        throw new PlannieError(
          `Příspěvek je ve stavu „${STATUS_LABEL[post.status]}" — obsah (${contentKeys.join(', ')}) už agent nemění, ` +
          'protože klient schválil jinou verzi. Lze změnit jen scheduledAt; obsah uprav ručně v Plannie.',
        );
      }

      const update: Partial<PostDoc> = { updatedAt: Date.now() };
      if (patch.title !== undefined) update.title = cleanTitle(patch.title);
      if (patch.description !== undefined) update.description = patch.description.trim();
      if (patch.mediaUrls !== undefined) update.mediaUrls = cleanUrls(patch.mediaUrls);
      if (patch.scheduledAt !== undefined) update.scheduledDate = parseDate(patch.scheduledAt, isEvent);

      const nextType = patch.postType ?? post.postType;
      if (patch.postType !== undefined) {
        if (!CONTENT_TYPES.includes(patch.postType)) throw new PlannieError(`Neznámý typ "${patch.postType}".`);
        update.postType = patch.postType;
        if (!isVideoType(patch.postType)) update.videoCategoryId = null;
      }
      if (patch.videoCategory !== undefined) {
        if (patch.videoCategory === null || patch.videoCategory === '') {
          update.videoCategoryId = null;
        } else {
          if (!isVideoType(nextType)) throw new PlannieError('Kategorii videa lze nastavit jen u typu video nebo reel.');
          update.videoCategoryId = resolveCategory(client, patch.videoCategory);
        }
      }

      await db.collection('posts').doc(postId).update(update);
      return { updated: present({ ...post, ...update } as PostDoc, client) };
    },

    async sendToClient(postIds: string[]) {
      if (!postIds.length) throw new PlannieError('Seznam postIds je prázdný.');
      const sent: ReturnType<typeof present>[] = [];
      const skipped: { id: string; title?: string; reason: string }[] = [];
      const clients = new Map<string, ClientDoc>();
      for (const id of [...new Set(postIds)]) {
        let post: PostDoc;
        try {
          post = await getPostDoc(id);
        } catch (e) {
          if (e instanceof PlannieError) { skipped.push({ id, reason: e.message }); continue; }
          throw e;
        }
        if (post.postType === 'event') { skipped.push({ id, title: post.title, reason: 'Události se klientovi neposílají ke schválení.' }); continue; }
        if (!SENDABLE.includes(post.status)) {
          skipped.push({ id, title: post.title, reason: `Je ve stavu „${STATUS_LABEL[post.status]}", posílá se jen Koncept nebo Vyžaduje úpravu.` });
          continue;
        }
        const client = clients.get(post.clientId) ?? await getClient(post.clientId);
        clients.set(client.id, client);
        const now = Date.now();
        // Like the app: requiresAction is deliberately left alone.
        await db.collection('posts').doc(id).update({ status: 'client_review', updatedAt: now });
        await logSentToClient(client, post, now);
        sent.push(present({ ...post, status: 'client_review', updatedAt: now }, client));
      }
      return { sent, ...(skipped.length ? { skipped } : {}) };
    },

    async addEvent(args: { clientId: string; name: string; date: string }) {
      const client = await getClient(args.clientId);
      const doc: Omit<PostDoc, 'id'> = {
        clientId: client.id,
        title: cleanTitle(args.name),
        description: '',
        postType: 'event',
        status: 'approved', // AddEventModal does the same; events have no content workflow
        scheduledDate: parseDate(args.date, true),
        mediaUrls: [],
        updatedAt: Date.now(),
        createdVia: 'mcp',
      };
      const dup = (await clientPosts(client.id)).find(
        (p) => p.postType === 'event' && p.scheduledDate === doc.scheduledDate && p.title.toLowerCase() === doc.title.toLowerCase(),
      );
      if (dup) return { created: null, existing: present(dup, client), note: 'Tahle událost už v plánu je.' };
      const ref = await db.collection('posts').add(doc);
      return { created: present({ id: ref.id, ...doc }, client) };
    },

    async addComment(args: { postId: string; text: string }) {
      const text = args.text.trim();
      if (!text) throw new PlannieError('Komentář nesmí být prázdný.');
      const post = await getPostDoc(args.postId);
      await db.collection('comments').add({
        postId: post.id,
        clientId: post.clientId,
        text,
        authorName: AGENCY_AUTHOR_NAME,
        authorType: 'admin',
        createdAt: Date.now(),
        resolvedAt: null,
      });
      return {
        ok: true,
        postId: post.id,
        postTitle: post.title,
        visibleToClient: post.status !== 'draft',
      };
    },
  };
}

export type Plannie = ReturnType<typeof createPlannie>;
