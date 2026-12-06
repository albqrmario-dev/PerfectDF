export function splitPlan(total, fields) {
  if (!Number.isInteger(total) || total < 1 || total > 1000) throw new Error('A divisão aceita documentos com 1 a 1000 páginas.');
  const mode = fields.modo || 'tamanho'; let groups = [];
  if (mode === 'paginas' || mode === 'tamanho') {
    const size = mode === 'paginas' ? 1 : Number(fields.tamanho ?? 1);
    if (!Number.isInteger(size) || size < 1 || size > total) throw new Error(`Use grupos de 1 a ${total} páginas.`);
    for (let start = 0; start < total; start += size) groups.push(Array.from({ length: Math.min(size, total - start) }, (_, i) => start + i));
  } else if (mode === 'intervalos') {
    const spec = String(fields.grupos || '').trim();
    if (!spec || spec.length > 20000) throw new Error('Informe os grupos separados por ponto e vírgula ou por linha.');
    groups = spec.split(/[;\n]/).map(group => {
      if (!group.trim()) throw new Error('Remova os grupos vazios da divisão.');
      const result = [];
      for (const part of group.split(',')) {
        const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
        if (!match) throw new Error('Intervalo inválido. Use 1-3; 4,6; 5.');
        const first = Number(match[1]), last = Number(match[2] || match[1]);
        if (first < 1 || last < first || last > total) throw new Error(`As páginas devem estar entre 1 e ${total}.`);
        for (let n = first; n <= last; n++) { if (result.includes(n - 1)) throw new Error('Uma página não pode se repetir dentro do mesmo grupo.'); result.push(n - 1); }
      }
      return result;
    });
  } else throw new Error('Modo de divisão inválido.');
  if (groups.length > 200 || groups.reduce((sum, group) => sum + group.length, 0) > 2000) throw new Error('Divida em até 200 arquivos e 2000 páginas de saída por operação. Use grupos maiores ou selecione intervalos.');
  return groups;
}
