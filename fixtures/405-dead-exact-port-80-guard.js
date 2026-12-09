// v18 dead-exact: the early-return guard compares against
// 'http://app.example.com:80' — :80 is the default http port and is
// elided from serialized origins, so the check never passes and the
// sink below it is unguarded.
window.addEventListener('message', (event) => {
  if (event.origin !== 'http://app.example.com:80') return;
  document.body.innerHTML = event.data.html;
});
