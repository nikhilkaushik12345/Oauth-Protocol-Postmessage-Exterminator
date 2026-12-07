// PINNED GAP: Map.get with a computed (non-literal) key cannot be
// resolved statically — the callback stays UNKNOWN.
const handlers = new Map([['message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}]]);
function pick(key) {
  window.addEventListener('message', handlers.get(key));
}
pick('message');
