/**
 * Backend API Tests - Plant Identification Journal
 *
 * Tests cover:
 *  - GET  /api/journal        → returns all entries
 *  - POST /api/identify       → validates input, calls AI, saves to journal
 *  - DELETE /api/journal/:id  → removes an entry
 *  - PATCH /api/journal/:id   → updates notes on an entry
 */

const request = require('supertest');
const fs = require('fs');
const path = require('path');

// ── Mock the Anthropic SDK before requiring server ────────────────────────
jest.mock('@anthropic-ai/sdk', () => {
  return jest.fn().mockImplementation(() => ({
    messages: {
      create: jest.fn()
    }
  }));
});

const Anthropic = require('@anthropic-ai/sdk');
const { app, JOURNAL_FILE, writeJournal, readJournal } = require('../server');

// ── Helpers ───────────────────────────────────────────────────────────────
const TEST_JOURNAL = path.join(__dirname, '..', 'data', 'journal.test.json');

function mockAnthropicResponse(plantData) {
  const instance = new Anthropic();
  instance.messages.create.mockResolvedValueOnce({
    content: [{ text: JSON.stringify(plantData) }]
  });
  // Also configure on the constructor mock so any new instance gets it
  Anthropic.mockImplementation(() => ({
    messages: {
      create: jest.fn().mockResolvedValue({
        content: [{ text: JSON.stringify(plantData) }]
      })
    }
  }));
}

const SAMPLE_PLANT = {
  isPlant: true,
  commonName: 'Peace Lily',
  scientificName: 'Spathiphyllum wallisii',
  confidence: 'high',
  description: 'A popular houseplant with glossy leaves and white flowers.',
  careNotes: 'Water weekly, indirect light, avoid drafts.'
};

// tiny valid JPEG bytes (1×1 white pixel)
const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U' +
  'HRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA' +
  'Ah8A/8QAFgABAQEAAAAAAAAAAAAAAAAABgUE/8QAIRAAAQMEAgMAAAAAAAAAAAAAAQIDBAAF' +
  'ERIxQWH/2gAIAQEAAT8AqtLSY2lqXJkuIQ2lxSlcjSRknJ5OMD2r/9k=',
  'base64'
);

// ── Setup / Teardown ──────────────────────────────────────────────────────
beforeEach(() => {
  // Start each test with a clean empty journal
  const dataDir = path.join(__dirname, '..', 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  writeJournal([]);
  jest.clearAllMocks();
});

afterAll(() => {
  // Restore empty journal after test suite
  writeJournal([]);
});

// ── GET /api/journal ──────────────────────────────────────────────────────
describe('GET /api/journal', () => {
  test('returns empty array when journal is empty', async () => {
    const res = await request(app).get('/api/journal');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('returns existing journal entries', async () => {
    const entries = [
      {
        id: 'abc-123',
        timestamp: new Date().toISOString(),
        commonName: 'Rose',
        scientificName: 'Rosa rubiginosa',
        confidence: 'high',
        description: 'A thorny flowering plant.',
        careNotes: 'Full sun.',
        photo: 'data:image/jpeg;base64,abc',
        notes: ''
      }
    ];
    writeJournal(entries);

    const res = await request(app).get('/api/journal');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].commonName).toBe('Rose');
    expect(res.body[0].id).toBe('abc-123');
  });

  test('returns multiple entries in order', async () => {
    writeJournal([
      { id: '1', commonName: 'Fern', scientificName: 'Pteridium', confidence: 'high', timestamp: new Date().toISOString(), photo: '', description: '', careNotes: '', notes: '' },
      { id: '2', commonName: 'Cactus', scientificName: 'Cactaceae', confidence: 'medium', timestamp: new Date().toISOString(), photo: '', description: '', careNotes: '', notes: '' }
    ]);
    const res = await request(app).get('/api/journal');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].commonName).toBe('Fern');
    expect(res.body[1].commonName).toBe('Cactus');
  });
});

// ── POST /api/identify ────────────────────────────────────────────────────
describe('POST /api/identify', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
  });

  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  test('returns 400 when no photo is provided', async () => {
    const res = await request(app)
      .post('/api/identify')
      .set('Content-Type', 'multipart/form-data');
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  test('returns 500 when ANTHROPIC_API_KEY is missing', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await request(app)
      .post('/api/identify')
      .attach('photo', TINY_JPEG, { filename: 'plant.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/api key/i);
  });

  test('successfully identifies a plant and saves it to the journal', async () => {
    mockAnthropicResponse(SAMPLE_PLANT);

    const res = await request(app)
      .post('/api/identify')
      .attach('photo', TINY_JPEG, { filename: 'plant.jpg', contentType: 'image/jpeg' })
      .field('notes', 'Found in the garden');

    expect(res.status).toBe(200);
    expect(res.body.commonName).toBe('Peace Lily');
    expect(res.body.scientificName).toBe('Spathiphyllum wallisii');
    expect(res.body.confidence).toBe('high');
    expect(res.body.id).toBeDefined();
    expect(res.body.timestamp).toBeDefined();
    expect(res.body.notes).toBe('Found in the garden');

    // Verify saved in journal
    const entries = readJournal();
    expect(entries).toHaveLength(1);
    expect(entries[0].commonName).toBe('Peace Lily');
  });

  test('returns 422 when image does not contain a plant', async () => {
    mockAnthropicResponse({ isPlant: false, error: 'No plant detected in the image' });

    const res = await request(app)
      .post('/api/identify')
      .attach('photo', TINY_JPEG, { filename: 'notaplant.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/no plant/i);

    // Nothing should be saved
    expect(readJournal()).toHaveLength(0);
  });

  test('rejects non-image file uploads', async () => {
    const res = await request(app)
      .post('/api/identify')
      .attach('photo', Buffer.from('not an image'), { filename: 'file.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
  });

  test('returns 422 when AI returns unparseable response', async () => {
    Anthropic.mockImplementation(() => ({
      messages: {
        create: jest.fn().mockResolvedValue({
          content: [{ text: 'This is not JSON at all' }]
        })
      }
    }));

    const res = await request(app)
      .post('/api/identify')
      .attach('photo', TINY_JPEG, { filename: 'plant.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(422);
  });

  test('newly identified plant is prepended to journal (newest first)', async () => {
    // Seed journal with one older entry
    writeJournal([{
      id: 'old-1',
      commonName: 'Fern',
      scientificName: 'Pteridium',
      confidence: 'high',
      timestamp: new Date(Date.now() - 10000).toISOString(),
      photo: '',
      description: '',
      careNotes: '',
      notes: ''
    }]);

    mockAnthropicResponse(SAMPLE_PLANT);

    await request(app)
      .post('/api/identify')
      .attach('photo', TINY_JPEG, { filename: 'plant.jpg', contentType: 'image/jpeg' });

    const entries = readJournal();
    expect(entries).toHaveLength(2);
    expect(entries[0].commonName).toBe('Peace Lily'); // newest first
    expect(entries[1].id).toBe('old-1');
  });
});

// ── DELETE /api/journal/:id ───────────────────────────────────────────────
describe('DELETE /api/journal/:id', () => {
  beforeEach(() => {
    writeJournal([
      { id: 'del-1', commonName: 'Rose', scientificName: 'Rosa', confidence: 'high', timestamp: new Date().toISOString(), photo: '', description: '', careNotes: '', notes: '' },
      { id: 'del-2', commonName: 'Tulip', scientificName: 'Tulipa', confidence: 'high', timestamp: new Date().toISOString(), photo: '', description: '', careNotes: '', notes: '' }
    ]);
  });

  test('deletes an existing entry', async () => {
    const res = await request(app).delete('/api/journal/del-1');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const entries = readJournal();
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe('del-2');
  });

  test('returns 404 for a non-existent entry', async () => {
    const res = await request(app).delete('/api/journal/nonexistent-id');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  test('journal is unchanged when deleting non-existent entry', async () => {
    await request(app).delete('/api/journal/bad-id');
    expect(readJournal()).toHaveLength(2);
  });
});

// ── PATCH /api/journal/:id ────────────────────────────────────────────────
describe('PATCH /api/journal/:id', () => {
  beforeEach(() => {
    writeJournal([{
      id: 'patch-1',
      commonName: 'Orchid',
      scientificName: 'Orchidaceae',
      confidence: 'high',
      timestamp: new Date().toISOString(),
      photo: '',
      description: '',
      careNotes: '',
      notes: ''
    }]);
  });

  test('updates notes on an existing entry', async () => {
    const res = await request(app)
      .patch('/api/journal/patch-1')
      .send({ notes: 'Spotted near the pond' });

    expect(res.status).toBe(200);
    expect(res.body.notes).toBe('Spotted near the pond');

    const entries = readJournal();
    expect(entries[0].notes).toBe('Spotted near the pond');
  });

  test('returns 404 for non-existent entry', async () => {
    const res = await request(app)
      .patch('/api/journal/nonexistent')
      .send({ notes: 'test' });
    expect(res.status).toBe(404);
  });

  test('ignores non-notes fields in patch body', async () => {
    const res = await request(app)
      .patch('/api/journal/patch-1')
      .send({ notes: 'Valid note', commonName: 'Hacked Name' });

    expect(res.status).toBe(200);
    const entries = readJournal();
    expect(entries[0].commonName).toBe('Orchid'); // unchanged
    expect(entries[0].notes).toBe('Valid note');
  });
});
