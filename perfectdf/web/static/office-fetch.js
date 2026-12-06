// Adapt the pinned LibreOffice runtime to static hosting without Content-Encoding headers.
// Only WASM and filesystem data stay gzipped on disk (each below 100 MB).
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (url.origin !== location.origin) throw new Error('Office: conexões externas não são permitidas.');
  if (/\/soffice\.(wasm|data)$/.test(url.pathname)) {
    url.pathname += '.gz';
    const response = await originalFetch(url.href, options);
    if (!response.ok) throw new Error(`Office: não foi possível carregar o motor (${response.status}).`);
    parent.postMessage({ type: 'lo-progress', stage: url.pathname.endsWith('.wasm.gz') ? 'Carregando motor Office' : 'Carregando fontes e recursos Office' }, location.origin);
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip')), {
      headers: { 'Content-Type': url.pathname.endsWith('.wasm.gz') ? 'application/wasm' : 'application/octet-stream' },
    });
  }
  return originalFetch(input, options);
};
