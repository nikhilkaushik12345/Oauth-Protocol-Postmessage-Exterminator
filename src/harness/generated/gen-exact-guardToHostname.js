window.addEventListener('message', (event) => {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
