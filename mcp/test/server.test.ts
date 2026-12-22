/**
 * End-to-end: a real MCP client talks to the server, which writes to the Firestore emulator.
 * Run with `npm test` (starts the emulator).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { connectFirestore } from '../src/firebase.js';
import { createPlannie } from '../src/plannie.js';
import { createServer } from '../src/server.js';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Spusť přes `npm test` (potřebuje Firestore emulátor).');

const db = connectFirestore({ ...process.env, PLANNIE_PROJECT_ID: 'demo-plannie' });
const client = new Client({ name: 'test', version: '0' });
let clientId = '';

async function call(name: string, args: Record<string, unknown>) {
  const res = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
  const text = res.content[0].text;
  return { isError: Boolean(res.isError), text, data: res.isError ? null : JSON.parse(text) };
}

before(async () => {
  const ref = await db.collection('clients').add({
    name: 'Kavárna Test', shareableLinkId: 'abc123', googleDriveLink: '', isActive: true, createdAt: Date.now(),
    videoCategories: [{ id: 'cat1', name: 'Rozhovory', color: 'blue' }],
  });
  clientId = ref.id;
  await db.collection('clients').add({ name: 'Starý klient', shareableLinkId: 'old', isActive: false, createdAt: 0 });
  const plannie = createPlannie(db, { timeZone: 'Europe/Prague', appUrl: 'https://plannie.test/' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(plannie).connect(a);
  await client.connect(b);
});

after(async () => { await client.close(); });

test('exposes the tools and instructions', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'add_comment', 'add_event', 'create_posts', 'get_client_plan', 'get_post', 'list_clients', 'send_to_client', 'update_post',
  ]);
  assert.match(client.getInstructions() ?? '', /Koncept/);
});

test('list_clients hides inactive by default', async () => {
  const { data } = await call('list_clients', {});
  assert.deepEqual(data.map((c: { name: string }) => c.name), ['Kavárna Test']);
  assert.equal(data[0].portalUrl, 'https://plannie.test/client/abc123');
  const all = await call('list_clients', { includeInactive: true });
  assert.equal(all.data.length, 2);
});

test('create_posts writes drafts in the app\'s document shape', async () => {
  const { data } = await call('create_posts', {
    clientId,
    posts: [
      { title: 'Vánoční menu', description: 'Ochutnejte…\n#vanoce', postType: 'carousel', scheduledAt: '2027-12-20T10:00', mediaUrls: ['https://drive.google.com/x'] },
      { title: 'Rozhovor s baristou', postType: 'reel', scheduledAt: '2027-12-22', videoCategory: 'rozhovory' },
    ],
  });
  assert.equal(data.created.length, 2);
  assert.equal(data.visibleToClient, false);
  const doc = (await db.collection('posts').doc(data.created[0].id).get()).data()!;
  assert.deepEqual(
    { ...doc, updatedAt: 0 },
    {
      clientId, title: 'Vánoční menu', description: 'Ochutnejte…\n#vanoce', postType: 'carousel',
      mediaUrls: ['https://drive.google.com/x'], status: 'draft', scheduledDate: Date.UTC(2027, 11, 20, 9), updatedAt: 0, createdVia: 'mcp',
    },
  );
  const reel = (await db.collection('posts').doc(data.created[1].id).get()).data()!;
  assert.equal(reel.videoCategoryId, 'cat1');
  assert.equal(data.created[1].scheduledAt, '2027-12-22T09:00');
});

test('create_posts is safe to retry and atomic on bad input', async () => {
  const retry = await call('create_posts', { clientId, posts: [{ title: 'vánoční MENU', postType: 'carousel', scheduledAt: '2027-12-20T10:00' }] });
  assert.equal(retry.data.created.length, 0);
  assert.equal(retry.data.skipped.length, 1);

  const before = (await db.collection('posts').where('clientId', '==', clientId).get()).size;
  const bad = await call('create_posts', {
    clientId,
    posts: [
      { title: 'OK', postType: 'post', scheduledAt: '2027-12-23' },
      { title: 'Špatně', postType: 'image', scheduledAt: '2027-12-24', videoCategory: 'Rozhovory' },
    ],
  });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /#2/);
  assert.equal((await db.collection('posts').where('clientId', '==', clientId).get()).size, before);
});

test('get_client_plan filters by range and status', async () => {
  const { data } = await call('get_client_plan', { clientId, from: '2027-12-20', to: '2027-12-20' });
  assert.deepEqual(data.items.map((i: { title: string }) => i.title), ['Vánoční menu']);
  assert.equal(data.items[0].statusLabel, 'Koncept');
  assert.equal(data.items[0].weekday, 'po');
  assert.match(data.items[0].adminCalendarUrl, /\/kalendar\//);
  const none = await call('get_client_plan', { clientId, status: ['approved'] });
  assert.equal(none.data.count, 0);
});

test('send_to_client moves drafts to review and logs activity', async () => {
  const plan = await call('get_client_plan', { clientId });
  const id = plan.data.items[0].id;
  const { data } = await call('send_to_client', { postIds: [id, 'neexistuje'] });
  assert.equal(data.sent[0].statusLabel, 'Ke schválení');
  assert.equal(data.skipped.length, 1);
  const act = await db.collection('activity').where('postId', '==', id).get();
  assert.equal(act.size, 1);
  assert.equal(act.docs[0].data().type, 'sent_to_client');
  assert.equal(act.docs[0].data().clientName, 'Kavárna Test');

  const again = await call('send_to_client', { postIds: [id] });
  assert.equal(again.data.sent.length, 0);
});

test('update_post edits drafts but protects approved content', async () => {
  const { data } = await call('create_posts', { clientId, posts: [{ title: 'Recenze', postType: 'post', scheduledAt: '2027-12-27T18:00' }] });
  const id = data.created[0].id;
  const upd = await call('update_post', { postId: id, description: 'Nový popisek', postType: 'video', videoCategory: 'cat1' });
  assert.equal(upd.data.updated.description, 'Nový popisek');
  assert.equal(upd.data.updated.videoCategory, 'Rozhovory');

  await db.collection('posts').doc(id).update({ status: 'approved' });
  const blocked = await call('update_post', { postId: id, description: 'Jiný' });
  assert.equal(blocked.isError, true);
  assert.match(blocked.text, /Schváleno/);
  const moved = await call('update_post', { postId: id, scheduledAt: '2027-12-28T18:00' });
  assert.equal(moved.data.updated.scheduledAt, '2027-12-28T18:00');
});

test('add_event creates an all-day event once', async () => {
  const first = await call('add_event', { clientId, name: 'Silvestr', date: '2027-12-31T20:00' });
  assert.equal(first.data.created.scheduledAt, '2027-12-31T00:00');
  const doc = (await db.collection('posts').doc(first.data.created.id).get()).data()!;
  assert.equal(doc.postType, 'event');
  assert.equal(doc.status, 'approved');
  const second = await call('add_event', { clientId, name: 'silvestr', date: '2027-12-31' });
  assert.equal(second.data.created, null);
  const edit = await call('update_post', { postId: first.data.created.id, description: 'x' });
  assert.equal(edit.isError, true);
});

test('add_comment writes an agency comment visible in get_post', async () => {
  const plan = await call('get_client_plan', { clientId, from: '2027-12-20', to: '2027-12-20' });
  const id = plan.data.items[0].id;
  const c = await call('add_comment', { postId: id, text: 'Upravili jsme fotku.' });
  assert.equal(c.data.visibleToClient, true);
  const post = await call('get_post', { postId: id });
  assert.equal(post.data.comments.length, 1);
  assert.equal(post.data.comments[0].author, 'agentura');
  const raw = (await db.collection('comments').where('postId', '==', id).get()).docs[0].data();
  assert.equal(raw.authorType, 'admin');
  assert.equal(raw.authorName, 'Agency');
  assert.equal(raw.resolvedAt, null);
});

test('helpful errors', async () => {
  const r = await call('get_client_plan', { clientId: 'nope' });
  assert.equal(r.isError, true);
  assert.match(r.text, /list_clients/);
  const d = await call('create_posts', { clientId, posts: [{ title: 'X', postType: 'post', scheduledAt: 'zítra' }] });
  assert.equal(d.isError, true);
  assert.match(d.text, /YYYY-MM-DD/);
});
