// Plant Journal - Frontend App

const state = {
  photoFile: null,
  photoDataUrl: null,
  currentEntryId: null
};

// ── DOM refs ──────────────────────────────────────────────────────────────
const photoInput      = document.getElementById('photoInput');
const photoPreview    = document.getElementById('photoPreview');
const previewWrapper  = document.getElementById('previewWrapper');
const uploadPrompt    = document.getElementById('uploadPrompt');
const retakeBtn       = document.getElementById('retakeBtn');
const notesField      = document.getElementById('notesField');
const userNotes       = document.getElementById('userNotes');
const actionBar       = document.getElementById('actionBar');
const identifyBtn     = document.getElementById('identifyBtn');
const loadingState    = document.getElementById('loadingState');
const resultCard      = document.getElementById('resultCard');
const errorState      = document.getElementById('errorState');
const errorMessage    = document.getElementById('errorMessage');
const retryBtn        = document.getElementById('retryBtn');
const identifyAnotherBtn = document.getElementById('identifyAnotherBtn');

const journalList     = document.getElementById('journalList');
const journalEmpty    = document.getElementById('journalEmpty');

const entryModal      = document.getElementById('entryModal');
const modalOverlay    = document.getElementById('modalOverlay');
const modalClose      = document.getElementById('modalClose');
const modalDelete     = document.getElementById('modalDelete');
const modalSaveNotes  = document.getElementById('modalSaveNotes');

// ── Tab switching ─────────────────────────────────────────────────────────
export function switchTab(tabName) {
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
  if (tabName === 'journal') loadJournal();
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// ── Photo capture ─────────────────────────────────────────────────────────
photoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  handlePhotoSelected(file);
});

export function handlePhotoSelected(file) {
  state.photoFile = file;
  const reader = new FileReader();
  reader.onload = (ev) => {
    state.photoDataUrl = ev.target.result;
    photoPreview.src = ev.target.result;
    photoPreview.alt = 'Selected plant photo';
    previewWrapper.hidden = false;
    uploadPrompt.hidden = true;
    notesField.hidden = false;
    actionBar.hidden = false;
    resultCard.hidden = true;
    errorState.hidden = true;
  };
  reader.readAsDataURL(file);
}

retakeBtn.addEventListener('click', resetCapture);
identifyAnotherBtn.addEventListener('click', resetCapture);
retryBtn.addEventListener('click', resetCapture);

export function resetCapture() {
  state.photoFile = null;
  state.photoDataUrl = null;
  photoInput.value = '';
  previewWrapper.hidden = true;
  uploadPrompt.hidden = false;
  notesField.hidden = true;
  actionBar.hidden = true;
  resultCard.hidden = true;
  errorState.hidden = true;
  loadingState.hidden = true;
  userNotes.value = '';
}

// ── Identify plant ────────────────────────────────────────────────────────
identifyBtn.addEventListener('click', identifyPlant);

export async function identifyPlant() {
  if (!state.photoFile) return;

  loadingState.hidden = false;
  actionBar.hidden = true;
  notesField.hidden = true;
  previewWrapper.hidden = true;
  resultCard.hidden = true;
  errorState.hidden = true;

  const formData = new FormData();
  formData.append('photo', state.photoFile);
  formData.append('notes', userNotes.value.trim());

  try {
    const res = await fetch('/api/identify', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Identification failed');
    }

    showResult(data);
    loadingState.hidden = true;
  } catch (err) {
    loadingState.hidden = true;
    showError(err.message || 'Something went wrong. Please try again.');
  }
}

export function showResult(entry) {
  document.getElementById('resultCommonName').textContent = entry.commonName;
  document.getElementById('resultScientificName').textContent = entry.scientificName;
  document.getElementById('resultDescription').textContent = entry.description;
  document.getElementById('resultCareNotes').textContent = entry.careNotes;

  const badge = document.getElementById('resultConfidence');
  badge.textContent = entry.confidence;
  badge.className = `confidence-badge ${entry.confidence}`;

  resultCard.hidden = false;
}

export function showError(message) {
  errorMessage.textContent = message;
  errorState.hidden = false;
  actionBar.hidden = false;
  notesField.hidden = false;
  previewWrapper.hidden = false;
}

// ── Journal ───────────────────────────────────────────────────────────────
export async function loadJournal() {
  try {
    const res = await fetch('/api/journal');
    const entries = await res.json();
    renderJournal(entries);
  } catch {
    journalList.innerHTML = '<li style="padding:20px;color:#d62828;">Failed to load journal.</li>';
  }
}

export function renderJournal(entries) {
  journalList.innerHTML = '';
  if (!entries || entries.length === 0) {
    journalEmpty.hidden = false;
    return;
  }
  journalEmpty.hidden = true;

  entries.forEach(entry => {
    const li = document.createElement('li');
    li.className = 'journal-entry';
    li.setAttribute('data-id', entry.id);
    li.setAttribute('role', 'button');
    li.setAttribute('tabindex', '0');
    li.setAttribute('aria-label', `View ${entry.commonName} entry`);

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

    li.addEventListener('click', () => openEntryModal(entry));
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') openEntryModal(entry);
    });

    journalList.appendChild(li);
  });
}

// ── Entry modal ───────────────────────────────────────────────────────────
export function openEntryModal(entry) {
  state.currentEntryId = entry.id;

  document.getElementById('modalPhoto').src = entry.photo;
  document.getElementById('modalPhoto').alt = entry.commonName;
  document.getElementById('modalPlantName').textContent = entry.commonName;
  document.getElementById('modalScientific').textContent = entry.scientificName;
  document.getElementById('modalDescription').textContent = entry.description;
  document.getElementById('modalCare').textContent = entry.careNotes;
  document.getElementById('modalNotes').value = entry.notes || '';
  document.getElementById('modalDate').textContent = new Date(entry.timestamp).toLocaleString();

  entryModal.hidden = false;
  modalOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
}

export function closeModal() {
  entryModal.hidden = true;
  modalOverlay.hidden = true;
  document.body.style.overflow = '';
  state.currentEntryId = null;
}

modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', closeModal);

modalSaveNotes.addEventListener('click', async () => {
  if (!state.currentEntryId) return;
  const notes = document.getElementById('modalNotes').value;
  try {
    await fetch(`/api/journal/${state.currentEntryId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes })
    });
    modalSaveNotes.textContent = 'Saved!';
    setTimeout(() => { modalSaveNotes.textContent = 'Save Notes'; }, 1500);
  } catch {
    modalSaveNotes.textContent = 'Failed';
  }
});

modalDelete.addEventListener('click', async () => {
  if (!state.currentEntryId) return;
  if (!confirm('Delete this journal entry?')) return;
  try {
    const res = await fetch(`/api/journal/${state.currentEntryId}`, { method: 'DELETE' });
    if (res.ok) {
      closeModal();
      loadJournal();
    }
  } catch {
    alert('Failed to delete entry.');
  }
});

// ── Utilities ─────────────────────────────────────────────────────────────
export function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str || ''));
  return div.innerHTML;
}

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric'
  });
}
