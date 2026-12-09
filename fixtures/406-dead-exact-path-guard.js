// v18 dead-exact: the early-return guard compares against
// 'https://app.example.com/callback' — origins never include a path,
// so the check never passes and the sink below it is unguarded.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com/callback') return;
  document.body.innerHTML = event.data.html;
});
