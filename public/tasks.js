const noteBody = document.querySelector('.note-body[data-note-id]');
const taskStatus = document.getElementById('task-status');

noteBody?.addEventListener('change', async (event) => {
  const checkbox = event.target.closest('.task-checkbox');
  if (!checkbox) return;

  const previousState = !checkbox.checked;
  checkbox.disabled = true;
  taskStatus.textContent = '';
  try {
    const response = await fetch(`/notes/${encodeURIComponent(noteBody.dataset.noteId)}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        line: Number(checkbox.dataset.line),
        checked: checkbox.checked
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not update task');
  } catch (error) {
    checkbox.checked = previousState;
    taskStatus.textContent = error.message || 'Could not update task';
  } finally {
    checkbox.disabled = false;
  }
});
