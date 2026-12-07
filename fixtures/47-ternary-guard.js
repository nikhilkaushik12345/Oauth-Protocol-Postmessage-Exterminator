// Fixture: ternary origin check into a boolean, then guard.
window.addEventListener('message', (event) => {
  const ok = event.origin === 'https://app.example.com' ? true : false;
  if (!ok) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
