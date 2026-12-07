// Fixture: partial validation via startsWith.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
