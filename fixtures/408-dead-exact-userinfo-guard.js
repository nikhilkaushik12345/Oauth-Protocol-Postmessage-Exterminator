// v18 dead-exact: the early-return guard compares against
// 'https://user@app.example.com' — origins never include userinfo,
// so the check never passes and the sink below it is unguarded.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://user@app.example.com') return;
  document.body.innerHTML = event.data.html;
});
