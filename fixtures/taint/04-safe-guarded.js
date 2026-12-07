// Taint fixture 04: SAFE — exact origin guard, echo back to event.origin,
// same-origin token exchange. No leak.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  const code = event.data.code;
  event.source.postMessage({ type: 'ack' }, event.origin);
  fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
});
