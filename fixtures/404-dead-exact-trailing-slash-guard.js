// v18 dead-exact: the early-return guard compares against
// 'https://app.example.com/' — origins never carry a trailing slash,
// so the check never passes and the sink below it is unguarded.
// (Fixture 169 is the same shape; this pins the negative-guard form
// alongside it.)
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com/') return;
  document.body.innerHTML = event.data.html;
});
