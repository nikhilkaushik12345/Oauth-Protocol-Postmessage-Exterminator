// Fixture: RegExp built from a template literal.
window.addEventListener('message', (event) => {
  if (!new RegExp(`^https://app.example.com$`).test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
