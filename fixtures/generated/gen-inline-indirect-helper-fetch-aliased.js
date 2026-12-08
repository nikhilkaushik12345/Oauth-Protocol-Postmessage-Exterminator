// v12 generated fixture: shape=inline validation=indirect-helper sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.addEventListener('message', (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
