// v13: ternary guard — the sink in the consequent runs only when the exact
// check holds.
window.addEventListener('message', (event) => {
  event.origin === 'https://app.example.com' ? document.body.innerHTML = event.data.html : null;
});
