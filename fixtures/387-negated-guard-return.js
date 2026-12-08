// v13: negated guard — `if (!(origin === X)) return;` returns for every
// untrusted origin, so the sink after it is guarded.
window.addEventListener('message', (event) => {
  if (!(event.origin === 'https://app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
