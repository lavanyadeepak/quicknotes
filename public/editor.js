const textarea = document.getElementById('note-body');
const toolbar = document.getElementById('toolbar');
const fileInput = document.getElementById('file-input');

function getSelection() {
  return { start: textarea.selectionStart, end: textarea.selectionEnd };
}

function setSelection(start, end) {
  textarea.selectionStart = start;
  textarea.selectionEnd = end;
  textarea.focus();
}

function insertAtCursor(text) {
  const sel = getSelection();
  const value = textarea.value;
  textarea.value = value.slice(0, sel.start) + text + value.slice(sel.end);
  const pos = sel.start + text.length;
  setSelection(pos, pos);
}

function wrapSelection(before, after) {
  const sel = getSelection();
  const selected = textarea.value.slice(sel.start, sel.end);
  const text = before + selected + after;
  insertAtCursor(text);
  setSelection(sel.start, sel.start + text.length);
}

// --- Toolbar buttons ---

toolbar.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-action');
  textarea.focus();
  switch (action) {
    case 'bold':
      wrapSelection('**', '**');
      break;
    case 'italic':
      wrapSelection('*', '*');
      break;
    case 'link': {
      const url = prompt('Enter URL:');
      if (url) {
        const sel = getSelection();
        const text = textarea.value.slice(sel.start, sel.end) || url;
        insertAtCursor('[' + text + '](' + url + ')');
      }
      break;
    }
    case 'task': {
      // Prefix every selected line (or the current line) with an unchecked task marker.
      const sel = getSelection();
      const value = textarea.value;
      const lineStart = value.lastIndexOf('\n', sel.start - 1) + 1;
      let lineEnd = value.indexOf('\n', sel.end);
      if (lineEnd === -1) lineEnd = value.length;
      const block = value.slice(lineStart, lineEnd).split('\n').map((l) => l.replace(/^(\s*)(?:[-+*]\s+(?:\[[ xX]\]\s+)?)?/, '$1- [ ] ')).join('\n');
      textarea.value = value.slice(0, lineStart) + block + value.slice(lineEnd);
      setSelection(lineStart + block.length, lineStart + block.length);
      break;
    }
    case 'image':
      fileInput.click();
      break;
  }
});

// --- File upload via toolbar ---

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await uploadAndInsert(file);
  e.target.value = '';
});

// --- Paste-to-upload ---

textarea.addEventListener('paste', async (e) => {
  const items = Array.from((e.clipboardData || window.clipboardData).items || []);
  const images = items
    .filter((item) => item.type && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter(Boolean);
  if (!images.length) return;
  e.preventDefault();
  for (const image of images) await uploadAndInsert(image);
});

async function uploadAndInsert(file) {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  try {
    const res = await fetch('/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name || 'pasted-image',
        mime_type: file.type || 'application/octet-stream',
        data: base64
      })
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error || 'Upload failed');
    }
    const json = await res.json();
    if (json.url) {
      insertAtCursor('![](' + json.url + ')\n');
    }
  } catch (err) {
    console.error('Image upload failed:', err);
    alert(err.message || 'Failed to upload image.');
  }
}
