// v18 dead-exact, const-resolved shape: TRUSTED resolves through the
// file-level string const to 'https://app.example.com:443', which no
// serialized origin can equal — the guard is dead and the sink below
// it is unguarded.
const TRUSTED = 'https://app.example.com:443';
window.addEventListener('message', (event) => {
  if (event.origin !== TRUSTED) return;
  document.body.innerHTML = event.data.html;
});
