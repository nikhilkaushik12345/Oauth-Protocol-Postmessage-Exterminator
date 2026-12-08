// v13: negated short-circuit — the sink runs exactly when the origin is NOT
// the trusted one, so it is unguarded even though an exact comparison exists.
window.addEventListener('message', (event) => {
  event.origin !== 'https://app.example.com' && (document.body.innerHTML = event.data.html);
});
