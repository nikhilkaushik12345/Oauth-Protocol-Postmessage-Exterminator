// v18 dead-exact: the early-return guard compares against
// 'https://app.example.com:443', but origins never include the default
// port — the check never passes, so the sink below it is unguarded.
// The guard is labelled DEAD_EXACT_ORIGIN_VALIDATION, not EXACT.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com:443') return;
  document.body.innerHTML = event.data.html;
});
