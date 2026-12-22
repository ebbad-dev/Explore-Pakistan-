import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Story } from '../src/modules/stories/story.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createUser({ email, role = 'traveler' } = {}) {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  return User.create({ name: 'Test User', email, passwordHash, emailVerified: true, role });
}

async function loginAgent(agent, email) {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
}

async function loginAsAdmin(agent, email = 'admin@example.com') {
  await createUser({ email, role: 'admin' });
  await loginAgent(agent, email);
}

async function loginAsTraveler(agent, email = 'traveler@example.com') {
  await createUser({ email, role: 'traveler' });
  await loginAgent(agent, email);
}

describe('Stories', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Story.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('public GET /stories', () => {
    it('only returns published stories', async () => {
      await Story.create({ slug: 'published-one', title: 'Published', category: 'food', isPublished: true });
      await Story.create({ slug: 'draft-one', title: 'Draft', category: 'food', isPublished: false });

      const res = await request(app).get('/api/v1/stories');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].slug).toBe('published-one');
    });

    it('GET /stories/:slug 404s for an unpublished or unknown slug', async () => {
      await Story.create({ slug: 'draft-two', title: 'Draft', category: 'food', isPublished: false });
      expect((await request(app).get('/api/v1/stories/draft-two')).status).toBe(404);
      expect((await request(app).get('/api/v1/stories/no-such-slug')).status).toBe(404);
    });

    it('does not cache published list or detail and never reveals an unpublished update', async () => {
      const story = await Story.create({slug:'live-story',title:'Live',category:'food'});
      expect((await request(app).get('/api/v1/stories')).headers['cache-control']).toBe('no-store');
      expect((await request(app).get('/api/v1/stories/live-story')).headers['cache-control']).toBe('no-store');
      await Story.updateOne({_id:story._id},{$set:{isPublished:false}});
      expect((await request(app).get('/api/v1/stories/live-story')).status).toBe(404);
      expect((await request(app).get('/api/v1/stories')).body.data.items).toEqual([]);
    });

    it('filters by category', async () => {
      await Story.create({ slug: 'heritage-one', title: 'H', category: 'heritage' });
      await Story.create({ slug: 'food-one', title: 'F', category: 'food' });
      const res = await request(app).get('/api/v1/stories?category=food');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].slug).toBe('food-one');
    });
  });

  describe('admin story management — authorization', () => {
    it('rejects an unauthenticated request with 401', async () => {
      expect((await request(app).get('/api/v1/admin/stories')).status).toBe(401);
      expect((await request(app).post('/api/v1/admin/stories').send({})).status).toBe(401);
    });

    it('rejects a traveler with 403', async () => {
      const agent = request.agent(app);
      await loginAsTraveler(agent);
      const res = await agent.get('/api/v1/admin/stories');
      expect(res.status).toBe(403);
    });
  });

  describe('admin story management — CRUD', () => {
    it('creates, lists (including unpublished), updates, and deletes a story, each logged to the audit log', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      let csrf = await getCsrf(agent);

      const create = await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({
        title: 'New story', slug: 'new-story', category: 'heritage', isPublished: false,
      });
      expect(create.status).toBe(201);
      expect(create.body.data.isPublished).toBe(false);
      expect(create.body.data.publishedAt).toBeNull();
      const id = create.body.data._id;

      // Unpublished stories are invisible publicly but visible to the admin list.
      expect((await request(app).get('/api/v1/stories/new-story')).status).toBe(404);
      const adminList = await agent.get('/api/v1/admin/stories');
      expect(adminList.body.data.items.map((s) => s.slug)).toContain('new-story');

      csrf = await getCsrf(agent);
      const publish = await agent.patch(`/api/v1/admin/stories/${id}`).set('x-csrf-token', csrf).send({ isPublished: true });
      expect(publish.status).toBe(200);
      expect(publish.body.data.isPublished).toBe(true);
      expect(publish.body.data.publishedAt).not.toBeNull();
      expect((await request(app).get('/api/v1/stories/new-story')).status).toBe(200);

      csrf = await getCsrf(agent);
      const del = await agent.delete(`/api/v1/admin/stories/${id}`).set('x-csrf-token', csrf);
      expect(del.status).toBe(200);
      expect(await Story.findById(id)).toBeNull();

      const logs = await AuditLog.find({ resourceType: 'Story' }).lean();
      expect(logs.map((l) => l.action).sort()).toEqual(['story.create', 'story.delete', 'story.update']);
    });

    it('rejects a duplicate slug', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      await Story.create({ slug: 'taken', title: 'Taken', category: 'food' });
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'Another', slug: 'taken', category: 'food' });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown category', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'X', slug: 'x', category: 'not-a-category' });
      expect(res.status).toBe(400);
    });

    it('rejects an unrecognized field outright (strict schema)', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'X', slug: 'x', category: 'food', authorId: 'injected' });
      expect(res.status).toBe(400);
    });

    it('404s for a nonexistent story id', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      expect((await agent.get('/api/v1/admin/stories/507f1f77bcf86cd799439011')).status).toBe(404);
    });

    it('requires CSRF on every mutation', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      expect((await agent.post('/api/v1/admin/stories').send({ title: 'X', slug: 'x', category: 'food' })).status).toBe(403);
    });
  });
});
