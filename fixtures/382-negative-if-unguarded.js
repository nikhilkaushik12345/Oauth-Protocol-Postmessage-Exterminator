// v13: polarity pin — the sink inside `if (origin !== X)` runs exactly when
// the origin is NOT the trusted one: unguarded. Pre-v13 it was marked guarded.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') {
    document.body.innerHTML = event.data.html;
  }
});
