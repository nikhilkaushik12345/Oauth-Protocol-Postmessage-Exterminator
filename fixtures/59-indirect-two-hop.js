// Fixture: two-hop indirect validation — isTrustedOrigin calls checkOrigin.
function checkOrigin(origin) { return origin === 'https://app.example.com'; }
function isTrustedOrigin(origin) { return checkOrigin(origin); }
window.addEventListener('message', (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
