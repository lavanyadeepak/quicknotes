// Inline "create folder on the fly": click a + button, type a name, press Enter.
(function () {
  function closeForms() {
    document.querySelectorAll('form.nb-new').forEach((f) => f.remove());
  }

  function openForm(button) {
    closeForms();
    const parent = button.dataset.parent || '';
    const form = document.createElement('form');
    form.method = 'post';
    form.action = '/notebooks';
    form.className = 'nb-new';

    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.name = 'parent_id';
    hidden.value = parent;

    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'title';
    input.placeholder = parent ? 'Subfolder name' : 'Folder name';
    input.setAttribute('aria-label', input.placeholder);
    input.maxLength = 100;
    input.required = true;
    input.autocomplete = 'off';

    form.append(hidden, input);

    let slot;
    if (!parent) {
      slot = document.getElementById('root-new-folder');
    } else {
      const li = button.closest('li');
      const details = li.querySelector(':scope > details');
      if (details) details.open = true;
      slot = li.querySelector(':scope > .nb-new-slot, :scope > details > .nb-new-slot');
    }
    slot.appendChild(form);
    input.focus();

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') form.remove();
    });
    input.addEventListener('blur', () => {
      setTimeout(() => {
        if (!input.value.trim() && form.isConnected) form.remove();
      }, 120);
    });
  }

  document.addEventListener('click', (e) => {
    const button = e.target.closest('.nb-add');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    openForm(button);
  });
})();
