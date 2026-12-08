// v13: short-circuit guard — the sink runs only when the exact check holds.
// Same shape as fixture 337's minified app listener (`t.origin === X && (...)`).
window.addEventListener('message', (event) => {
  event.origin === 'https://app.example.com' && (document.body.innerHTML = event.data.html);
});
