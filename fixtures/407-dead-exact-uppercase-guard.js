// v18 dead-exact: the early-return guard compares against
// 'https://APP.EXAMPLE.COM' — origin scheme and host serialize
// lowercase, so the check never passes and the sink below it is
// unguarded.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://APP.EXAMPLE.COM') return;
  document.body.innerHTML = event.data.html;
});
