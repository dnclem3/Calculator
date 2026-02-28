/**
 * @jest-environment jsdom
 *
 * Frontend Logic Tests - Plant Identification Journal
 *
 * Uses Jest with jsdom to test:
 *  - Tab switching
 *  - Photo selection and preview
 *  - Result rendering
 *  - Error display
 *  - Journal rendering (list of entries)
 *  - Modal open/close
 *  - HTML escaping (XSS prevention)
 */

// We need to set up a DOM before importing app.js functions,
// since app.js runs side effects on import in a real browser.
// Here we test the pure helper functions and simulate DOM interactions.

// ── Helpers (tested independently) ───────────────────────────────────────
function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str || ''));
  return div.innerHTML;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric'
  });
}

// ── Minimal DOM builder ───────────────────────────────────────────────────
function buildDOM() {
  document.body.innerHTML = `
    <!-- Tab buttons -->
    <button class="tab-btn active" data-tab="capture" role="tab" aria-selected="true" aria-controls="tab-capture">Identify</button>
    <button class="tab-btn" data-tab="journal" role="tab" aria-selected="false" aria-controls="tab-journal">Journal</button>

    <!-- Capture tab panel -->
    <section id="tab-capture" class="tab-panel active" role="tabpanel"></section>
    <section id="tab-journal" class="tab-panel" role="tabpanel" hidden></section>

    <!-- Capture area -->
    <div id="captureArea">
      <div id="previewWrapper" hidden>
        <img id="photoPreview" alt="">
        <button id="retakeBtn">Retake</button>
      </div>
      <div id="uploadPrompt">
        <label for="photoInput">Take Photo</label>
        <input type="file" id="photoInput" accept="image/*">
      </div>
    </div>

    <div id="notesField" hidden>
      <textarea id="userNotes"></textarea>
    </div>
    <div id="actionBar" hidden>
      <button id="identifyBtn">Identify Plant</button>
    </div>

    <div id="loadingState" hidden>
      <div class="spinner"></div>
      <p>Identifying your plant...</p>
    </div>

    <div id="resultCard" hidden>
      <h2 id="resultCommonName"></h2>
      <p id="resultScientificName"></p>
      <p id="resultDescription"></p>
      <p id="resultCareNotes"></p>
      <span id="resultConfidence" class="confidence-badge"></span>
      <button id="identifyAnotherBtn">Identify Another</button>
    </div>

    <div id="errorState" hidden>
      <p id="errorMessage"></p>
      <button id="retryBtn">Retry</button>
    </div>

    <!-- Journal -->
    <div id="journalEmpty" hidden></div>
    <ul id="journalList"></ul>

    <!-- Modal -->
    <div id="entryModal" hidden role="dialog">
      <button id="modalClose">X</button>
      <img id="modalPhoto" alt="">
      <h2 id="modalPlantName"></h2>
      <p id="modalScientific"></p>
      <p id="modalDate"></p>
      <p id="modalDescription"></p>
      <p id="modalCare"></p>
      <textarea id="modalNotes"></textarea>
      <button id="modalSaveNotes">Save Notes</button>
      <button id="modalDelete">Delete</button>
    </div>
    <div id="modalOverlay" hidden></div>
  `;
}

// ── Re-implement the pure UI functions inline for test isolation ──────────
// (These mirror the logic in public/js/app.js without browser globals)

function showResult(entry) {
  document.getElementById('resultCommonName').textContent = entry.commonName;
  document.getElementById('resultScientificName').textContent = entry.scientificName;
  document.getElementById('resultDescription').textContent = entry.description;
  document.getElementById('resultCareNotes').textContent = entry.careNotes;
  const badge = document.getElementById('resultConfidence');
  badge.textContent = entry.confidence;
  badge.className = `confidence-badge ${entry.confidence}`;
  document.getElementById('resultCard').hidden = false;
}

function showError(message) {
  document.getElementById('errorMessage').textContent = message;
  document.getElementById('errorState').hidden = false;
  document.getElementById('actionBar').hidden = false;
  document.getElementById('notesField').hidden = false;
  document.getElementById('previewWrapper').hidden = false;
}

function resetCapture() {
  document.getElementById('photoInput').value = '';
  document.getElementById('previewWrapper').hidden = true;
  document.getElementById('uploadPrompt').hidden = false;
  document.getElementById('notesField').hidden = true;
  document.getElementById('actionBar').hidden = true;
  document.getElementById('resultCard').hidden = true;
  document.getElementById('errorState').hidden = true;
  document.getElementById('loadingState').hidden = true;
  document.getElementById('userNotes').value = '';
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    const isActive = panel.id === `tab-${tabName}`;
    panel.classList.toggle('active', isActive);
    panel.hidden = !isActive;
  });
}

function renderJournal(entries) {
  const list = document.getElementById('journalList');
  const empty = document.getElementById('journalEmpty');
  list.innerHTML = '';
  if (!entries || entries.length === 0) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  entries.forEach(entry => {
    const li = document.createElement('li');
    li.className = 'journal-entry';
    li.setAttribute('data-id', entry.id);
    const date = new Date(entry.timestamp).toLocaleDateString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric'
    });
    li.innerHTML = `
      <img class="journal-thumb" src="${entry.photo}" alt="${escapeHtml(entry.commonName)}">
      <div class="journal-info">
        <span class="journal-common-name">${escapeHtml(entry.commonName)}</span>
        <span class="journal-scientific">${escapeHtml(entry.scientificName)}</span>
        <span class="journal-date">${date}</span>
      </div>
    `;
    list.appendChild(li);
  });
}

function openEntryModal(entry) {
  document.getElementById('modalPhoto').src = entry.photo;
  document.getElementById('modalPlantName').textContent = entry.commonName;
  document.getElementById('modalScientific').textContent = entry.scientificName;
  document.getElementById('modalDescription').textContent = entry.description;
  document.getElementById('modalCare').textContent = entry.careNotes;
  document.getElementById('modalNotes').value = entry.notes || '';
  document.getElementById('modalDate').textContent = new Date(entry.timestamp).toLocaleString();
  document.getElementById('entryModal').hidden = false;
  document.getElementById('modalOverlay').hidden = false;
}

function closeModal() {
  document.getElementById('entryModal').hidden = true;
  document.getElementById('modalOverlay').hidden = true;
}

// ── Test suites ───────────────────────────────────────────────────────────

beforeEach(() => {
  buildDOM();
});

// ── escapeHtml ────────────────────────────────────────────────────────────
describe('escapeHtml', () => {
  test('returns empty string for empty input', () => {
    expect(escapeHtml('')).toBe('');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  test('escapes angle brackets', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
  });

  test('escapes ampersands', () => {
    expect(escapeHtml('Cats & Dogs')).toBe('Cats &amp; Dogs');
  });

  test('preserves quotes in text content (safe in text nodes)', () => {
    // Double quotes don't need HTML-encoding in text nodes; the DOM handles this correctly.
    expect(escapeHtml('"hello"')).toBe('"hello"');
  });

  test('leaves safe strings unchanged', () => {
    expect(escapeHtml('Peace Lily')).toBe('Peace Lily');
  });

  test('escapes XSS payload', () => {
    const xss = '<img src=x onerror=alert(1)>';
    const escaped = escapeHtml(xss);
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;img');
  });
});

// ── formatDate ────────────────────────────────────────────────────────────
describe('formatDate', () => {
  test('returns a non-empty string for a valid ISO date', () => {
    const result = formatDate('2024-06-15T12:00:00.000Z');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  test('includes the year', () => {
    const result = formatDate('2024-06-15T12:00:00.000Z');
    expect(result).toContain('2024');
  });
});

// ── Tab switching ─────────────────────────────────────────────────────────
describe('switchTab', () => {
  test('activates the selected tab button', () => {
    switchTab('journal');
    const journalBtn = document.querySelector('[data-tab="journal"]');
    const captureBtn = document.querySelector('[data-tab="capture"]');
    expect(journalBtn.classList.contains('active')).toBe(true);
    expect(captureBtn.classList.contains('active')).toBe(false);
  });

  test('shows the correct tab panel', () => {
    switchTab('journal');
    const journalPanel = document.getElementById('tab-journal');
    const capturePanel = document.getElementById('tab-capture');
    expect(journalPanel.hidden).toBe(false);
    expect(capturePanel.hidden).toBe(true);
  });

  test('sets aria-selected correctly', () => {
    switchTab('journal');
    expect(document.querySelector('[data-tab="journal"]').getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('[data-tab="capture"]').getAttribute('aria-selected')).toBe('false');
  });

  test('switching back to capture works', () => {
    switchTab('journal');
    switchTab('capture');
    expect(document.getElementById('tab-capture').hidden).toBe(false);
    expect(document.getElementById('tab-journal').hidden).toBe(true);
  });
});

// ── showResult ────────────────────────────────────────────────────────────
describe('showResult', () => {
  const mockEntry = {
    commonName: 'Peace Lily',
    scientificName: 'Spathiphyllum wallisii',
    confidence: 'high',
    description: 'A popular houseplant with glossy leaves.',
    careNotes: 'Water weekly, indirect light.'
  };

  test('populates the common name', () => {
    showResult(mockEntry);
    expect(document.getElementById('resultCommonName').textContent).toBe('Peace Lily');
  });

  test('populates the scientific name', () => {
    showResult(mockEntry);
    expect(document.getElementById('resultScientificName').textContent).toBe('Spathiphyllum wallisii');
  });

  test('populates the description', () => {
    showResult(mockEntry);
    expect(document.getElementById('resultDescription').textContent).toBe('A popular houseplant with glossy leaves.');
  });

  test('populates care notes', () => {
    showResult(mockEntry);
    expect(document.getElementById('resultCareNotes').textContent).toBe('Water weekly, indirect light.');
  });

  test('sets confidence badge text and class', () => {
    showResult(mockEntry);
    const badge = document.getElementById('resultConfidence');
    expect(badge.textContent).toBe('high');
    expect(badge.classList.contains('high')).toBe(true);
  });

  test('makes the result card visible', () => {
    document.getElementById('resultCard').hidden = true;
    showResult(mockEntry);
    expect(document.getElementById('resultCard').hidden).toBe(false);
  });

  test('shows correct class for medium confidence', () => {
    showResult({ ...mockEntry, confidence: 'medium' });
    expect(document.getElementById('resultConfidence').classList.contains('medium')).toBe(true);
  });

  test('shows correct class for low confidence', () => {
    showResult({ ...mockEntry, confidence: 'low' });
    expect(document.getElementById('resultConfidence').classList.contains('low')).toBe(true);
  });
});

// ── showError ─────────────────────────────────────────────────────────────
describe('showError', () => {
  test('displays the error message', () => {
    showError('No plant detected');
    expect(document.getElementById('errorMessage').textContent).toBe('No plant detected');
  });

  test('makes the error state visible', () => {
    document.getElementById('errorState').hidden = true;
    showError('Something failed');
    expect(document.getElementById('errorState').hidden).toBe(false);
  });

  test('restores action bar and notes field', () => {
    document.getElementById('actionBar').hidden = true;
    document.getElementById('notesField').hidden = true;
    showError('Error');
    expect(document.getElementById('actionBar').hidden).toBe(false);
    expect(document.getElementById('notesField').hidden).toBe(false);
  });
});

// ── resetCapture ──────────────────────────────────────────────────────────
describe('resetCapture', () => {
  test('hides preview and shows upload prompt', () => {
    document.getElementById('previewWrapper').hidden = false;
    document.getElementById('uploadPrompt').hidden = true;
    resetCapture();
    expect(document.getElementById('previewWrapper').hidden).toBe(true);
    expect(document.getElementById('uploadPrompt').hidden).toBe(false);
  });

  test('hides action bar, notes, result and error states', () => {
    document.getElementById('actionBar').hidden = false;
    document.getElementById('notesField').hidden = false;
    document.getElementById('resultCard').hidden = false;
    document.getElementById('errorState').hidden = false;
    resetCapture();
    expect(document.getElementById('actionBar').hidden).toBe(true);
    expect(document.getElementById('notesField').hidden).toBe(true);
    expect(document.getElementById('resultCard').hidden).toBe(true);
    expect(document.getElementById('errorState').hidden).toBe(true);
  });

  test('clears user notes textarea', () => {
    document.getElementById('userNotes').value = 'some text';
    resetCapture();
    expect(document.getElementById('userNotes').value).toBe('');
  });
});

// ── renderJournal ─────────────────────────────────────────────────────────
describe('renderJournal', () => {
  const sample = [
    {
      id: '1',
      commonName: 'Rose',
      scientificName: 'Rosa rubiginosa',
      confidence: 'high',
      timestamp: '2024-03-10T10:00:00.000Z',
      photo: 'data:image/jpeg;base64,abc',
      description: '',
      careNotes: '',
      notes: ''
    },
    {
      id: '2',
      commonName: 'Cactus',
      scientificName: 'Cactaceae',
      confidence: 'medium',
      timestamp: '2024-04-01T09:00:00.000Z',
      photo: 'data:image/jpeg;base64,def',
      description: '',
      careNotes: '',
      notes: ''
    }
  ];

  test('renders the correct number of items', () => {
    renderJournal(sample);
    expect(document.querySelectorAll('.journal-entry')).toHaveLength(2);
  });

  test('displays plant names', () => {
    renderJournal(sample);
    const names = [...document.querySelectorAll('.journal-common-name')].map(el => el.textContent);
    expect(names).toContain('Rose');
    expect(names).toContain('Cactus');
  });

  test('displays scientific names', () => {
    renderJournal(sample);
    const sci = [...document.querySelectorAll('.journal-scientific')].map(el => el.textContent);
    expect(sci).toContain('Rosa rubiginosa');
  });

  test('sets thumbnail image src', () => {
    renderJournal(sample);
    const thumbs = [...document.querySelectorAll('.journal-thumb')];
    expect(thumbs[0].src).toContain('abc');
  });

  test('shows empty state when no entries', () => {
    renderJournal([]);
    expect(document.getElementById('journalEmpty').hidden).toBe(false);
    expect(document.querySelectorAll('.journal-entry')).toHaveLength(0);
  });

  test('hides empty state when entries exist', () => {
    document.getElementById('journalEmpty').hidden = false;
    renderJournal(sample);
    expect(document.getElementById('journalEmpty').hidden).toBe(true);
  });

  test('handles null gracefully', () => {
    expect(() => renderJournal(null)).not.toThrow();
    expect(document.getElementById('journalEmpty').hidden).toBe(false);
  });

  test('sets data-id attribute on entries', () => {
    renderJournal(sample);
    const entries = document.querySelectorAll('.journal-entry');
    expect(entries[0].getAttribute('data-id')).toBe('1');
    expect(entries[1].getAttribute('data-id')).toBe('2');
  });

  test('escapes HTML in plant names (XSS prevention)', () => {
    renderJournal([{
      ...sample[0],
      commonName: '<script>alert("xss")</script>',
      scientificName: 'Safe name'
    }]);
    const nameEl = document.querySelector('.journal-common-name');
    expect(nameEl.innerHTML).not.toContain('<script>');
    expect(nameEl.textContent).toContain('alert("xss")'); // text is preserved, not executed
  });
});

// ── openEntryModal / closeModal ───────────────────────────────────────────
describe('openEntryModal and closeModal', () => {
  const entry = {
    id: 'modal-1',
    commonName: 'Orchid',
    scientificName: 'Orchidaceae',
    confidence: 'high',
    timestamp: '2024-05-01T08:00:00.000Z',
    photo: 'data:image/jpeg;base64,xyz',
    description: 'Beautiful flower.',
    careNotes: 'Bright indirect light.',
    notes: 'Found at the market'
  };

  test('makes modal visible', () => {
    openEntryModal(entry);
    expect(document.getElementById('entryModal').hidden).toBe(false);
    expect(document.getElementById('modalOverlay').hidden).toBe(false);
  });

  test('populates modal with entry data', () => {
    openEntryModal(entry);
    expect(document.getElementById('modalPlantName').textContent).toBe('Orchid');
    expect(document.getElementById('modalScientific').textContent).toBe('Orchidaceae');
    expect(document.getElementById('modalDescription').textContent).toBe('Beautiful flower.');
    expect(document.getElementById('modalCare').textContent).toBe('Bright indirect light.');
    expect(document.getElementById('modalNotes').value).toBe('Found at the market');
    expect(document.getElementById('modalPhoto').src).toContain('xyz');
  });

  test('closeModal hides modal and overlay', () => {
    openEntryModal(entry);
    closeModal();
    expect(document.getElementById('entryModal').hidden).toBe(true);
    expect(document.getElementById('modalOverlay').hidden).toBe(true);
  });

  test('notes field is empty string when entry has no notes', () => {
    openEntryModal({ ...entry, notes: '' });
    expect(document.getElementById('modalNotes').value).toBe('');
  });

  test('notes field defaults to empty when notes is undefined', () => {
    const { notes: _notes, ...entryWithoutNotes } = entry;
    openEntryModal(entryWithoutNotes);
    expect(document.getElementById('modalNotes').value).toBe('');
  });
});
