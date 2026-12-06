// Keeps form field state local to its source document.
export function createFormEditor(ctx) {
  let ready = false, loadedFormFile = null, formRequest = 0;
  async function loadFormEditor() {
    const editor = document.getElementById('form-fields-editor');
    if (!ctx.file() || !editor || loadedFormFile === ctx.file()) return;
    const file = ctx.file();
    const request = ++formRequest;
    ready = false;
    ctx.refresh();
    editor.textContent = 'Lendo os campos do documento…';
    try {
      const body = new FormData(); body.append('arquivo', file);
      const response = await ctx.request('/api/formularios/listar', { body });
      const result = await response.json();
      if (request !== formRequest || ctx.file() !== file) return;
      editor.replaceChildren();
      loadedFormFile = file;
      const values = {};
      const serialize = () => {
        document.getElementById('input-form-json').value = JSON.stringify(values);
      };
      for (const [index, field] of result.campos.entries()) {
        // A field can appear on several pages; one editor updates all its widgets.
        if (Object.hasOwn(values, field.nome)) continue;
        const row = document.createElement('div'); row.className = 'form-row';
        const label = document.createElement('label'); label.textContent = field.nome;
        const control = document.createElement(field.opcoes?.length ? 'select' : 'input');
        control.id = `pdf-field-${index}`; label.htmlFor = control.id;
        const boolean = ['checkbox', 'radiobutton', 'radio-button'].includes(field.tipo);
        if (boolean) {
          control.type = 'checkbox'; control.checked = field.valor !== 'Off';
          values[field.nome] = control.checked; row.classList.add('form-checkbox');
        } else {
          if (field.opcoes?.length && !field.valor) { const option = document.createElement('option'); option.value = ''; option.textContent = 'Escolha uma opção'; control.append(option); }
          if (field.opcoes?.length) for (const value of field.opcoes) {
            const option = document.createElement('option'); option.value = value; option.textContent = value; control.append(option);
          }
          control.className = 'input-control'; control.value = field.valor || '';
          values[field.nome] = control.value;
        }
        control.disabled = field.somente_leitura || !['text', 'checkbox', 'radiobutton', 'radio-button', 'listbox', 'combobox'].includes(field.tipo);
        if (control.disabled) { delete values[field.nome]; label.textContent += ' (somente leitura)'; }
        control.addEventListener('input', () => { values[field.nome] = boolean ? control.checked : control.value; serialize(); });
        row.append(label, control); editor.append(row);
      }
      serialize();
      ready = Object.keys(values).length > 0;
      ctx.refresh();
      if (!result.campos.length) editor.textContent = 'Este PDF não tem campos preenchíveis.';
    } catch (error) {
      if (request === formRequest) editor.textContent = error.message;
    }
  }
  return {
    get ready() { return ready; },
    load: loadFormEditor,
    reset() { formRequest++; loadedFormFile = null; ready = false; },
  };
}
