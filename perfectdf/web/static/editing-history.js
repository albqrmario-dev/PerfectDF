// Owns the editing session and its bounded undo/redo history.
export function createEditingHistory(ctx) {
  const { apply, undo, redo, restore, cancel, status } = ctx.controls;
  let original = null, undoFiles = [], redoFiles = [];

  function remember(file) {
    undoFiles.push(file);
    while (undoFiles.length > 10 || undoFiles.reduce((sum, item) => sum + item.size, 0) > 100 * 1024 * 1024) {
      undoFiles.shift();
    }
  }

  function sync() {
    const file = ctx.file(), busy = ctx.busy();
    apply.disabled = !ctx.canApply();
    undo.disabled = busy || !undoFiles.length;
    redo.disabled = busy || !redoFiles.length;
    restore.disabled = busy || !original || original === file;
    cancel.disabled = !busy;
    status.textContent = file
      ? `${undoFiles.length} alteração(ões) disponível(is) para desfazer. Histórico limitado a 10 etapas e 100 MB; original preservado.` : '';
  }

  apply.addEventListener('click', async () => {
    if (!ctx.canApply()) return;
    const { blob, name } = ctx.preview();
    const next = new File([blob], name || ctx.file().name, { type: 'application/pdf' });
    remember(ctx.file()); redoFiles = [];
    await ctx.open(next, true);
    ctx.feedback('Alterações aplicadas. Escolha a próxima ferramenta ou baixe o documento atual.', 'success');
  });
  undo.addEventListener('click', () => {
    if (ctx.busy() || !undoFiles.length) return;
    redoFiles.push(ctx.file()); ctx.open(undoFiles.pop(), true);
  });
  redo.addEventListener('click', () => {
    if (ctx.busy() || !redoFiles.length) return;
    remember(ctx.file()); ctx.open(redoFiles.pop(), true);
  });
  restore.addEventListener('click', () => {
    if (ctx.busy() || !original) return;
    remember(ctx.file()); redoFiles = []; ctx.open(original, true);
  });

  return {
    get original() { return original; },
    reset(file = null) { original = file; undoFiles = []; redoFiles = []; },
    sync,
  };
}
