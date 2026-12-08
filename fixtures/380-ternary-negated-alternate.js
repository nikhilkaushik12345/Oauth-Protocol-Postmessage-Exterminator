// v13: negated ternary — the sink in the alternate runs only when the exact
// check holds (the test is false exactly for the trusted origin).
window.addEventListener('message', (event) => {
  event.origin !== 'https://app.example.com' ? null : document.body.innerHTML = event.data.html;
});
