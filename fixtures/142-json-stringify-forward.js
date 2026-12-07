// JSON.stringify(event.data) forwarded to the parent window.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const s = JSON.stringify(event.data);
  window.parent.postMessage(s, 'https://app.example.com');
});
