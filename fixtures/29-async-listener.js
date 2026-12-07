window.addEventListener('message', async (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const res = await fetch('/api/ingest', { method: 'POST', body: JSON.stringify(event.data) });
  window.parent.postMessage({ ok: res.ok }, 'https://app.example.com');
});
