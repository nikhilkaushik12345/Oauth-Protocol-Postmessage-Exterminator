window.addEventListener('message', (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
