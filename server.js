const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image files are allowed'));
    }
    cb(null, true);
  }
});

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const JOURNAL_FILE = path.join(__dirname, 'data', 'journal.json');

function ensureDataDir() {
  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(JOURNAL_FILE)) {
    fs.writeFileSync(JOURNAL_FILE, JSON.stringify([]));
  }
}

function readJournal() {
  ensureDataDir();
  const raw = fs.readFileSync(JOURNAL_FILE, 'utf-8');
  return JSON.parse(raw);
}

function writeJournal(entries) {
  ensureDataDir();
  fs.writeFileSync(JOURNAL_FILE, JSON.stringify(entries, null, 2));
}

// GET all journal entries
app.get('/api/journal', (req, res) => {
  try {
    const entries = readJournal();
    res.json(entries);
  } catch (err) {
    res.status(500).json({ error: 'Failed to read journal' });
  }
});

// DELETE a journal entry
app.delete('/api/journal/:id', (req, res) => {
  try {
    const entries = readJournal();
    const index = entries.findIndex(e => e.id === req.params.id);
    if (index === -1) {
      return res.status(404).json({ error: 'Entry not found' });
    }
    entries.splice(index, 1);
    writeJournal(entries);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete entry' });
  }
});

// POST identify a plant and add to journal
app.post('/api/identify', (req, res, next) => {
  upload.single('photo')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No photo provided' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured' });
  }

  try {
    const client = new Anthropic({ apiKey });
    const base64Image = req.file.buffer.toString('base64');
    const mediaType = req.file.mimetype;

    const message = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: mediaType,
                data: base64Image
              }
            },
            {
              type: 'text',
              text: `You are a botanist and plant identification expert. Analyze this plant photo and respond with a JSON object only (no markdown, no extra text) in this exact format:
{
  "commonName": "Common name of the plant",
  "scientificName": "Scientific name (genus species)",
  "confidence": "high|medium|low",
  "description": "Brief 2-3 sentence description of the plant",
  "careNotes": "Brief care tips",
  "isPlant": true
}
If the image does not contain a plant, respond with:
{
  "isPlant": false,
  "error": "No plant detected in the image"
}`
            }
          ]
        }
      ]
    });

    const responseText = message.content[0].text.trim();
    let plantData;
    try {
      plantData = JSON.parse(responseText);
    } catch {
      return res.status(422).json({ error: 'Failed to parse plant identification response' });
    }

    if (!plantData.isPlant) {
      return res.status(422).json({ error: plantData.error || 'No plant detected' });
    }

    const entry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      photo: `data:${mediaType};base64,${base64Image}`,
      commonName: plantData.commonName,
      scientificName: plantData.scientificName,
      confidence: plantData.confidence,
      description: plantData.description,
      careNotes: plantData.careNotes,
      notes: req.body.notes || ''
    };

    const entries = readJournal();
    entries.unshift(entry);
    writeJournal(entries);

    res.json(entry);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    res.status(500).json({ error: 'Plant identification failed' });
  }
});

// Update notes on an existing journal entry
app.patch('/api/journal/:id', express.json(), (req, res) => {
  try {
    const entries = readJournal();
    const entry = entries.find(e => e.id === req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Entry not found' });
    }
    if (typeof req.body.notes === 'string') {
      entry.notes = req.body.notes;
    }
    writeJournal(entries);
    res.json(entry);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update entry' });
  }
});

module.exports = { app, readJournal, writeJournal, JOURNAL_FILE };

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Plant Journal server running on http://localhost:${PORT}`);
  });
}
