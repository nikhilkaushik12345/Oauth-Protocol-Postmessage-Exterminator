// v13: indexOf present-check — `!== -1` is a positive check, so the sink
// in its consequent branch is guarded. (Contrast 58/76/168: `=== -1` is
// the negative form, validated only after a return.)
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (ALLOWED.indexOf(event.origin) !== -1) {
    document.body.innerHTML = event.data.html;
  }
});
