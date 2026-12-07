// Fixture: indirect helper used in a negated guard.
function isTrusted(origin) { return origin === 'https://app.example.com'; }
window.addEventListener('message', (event) => {
  if (!isTrusted(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
