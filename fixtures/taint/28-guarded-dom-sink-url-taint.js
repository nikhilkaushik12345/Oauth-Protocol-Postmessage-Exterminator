// Taint fixture 28 (v16): LEAK (dom-sink) — the listener IS exactly
// guarded, but the sink's value comes from the URL (callback param),
// not from the receipt. A receipt guard does not protect URL-derived
// data: an attacker crafts the URL, any trusted-origin message then
// triggers the sink with the attacker value.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  document.body.innerHTML = code;
});
