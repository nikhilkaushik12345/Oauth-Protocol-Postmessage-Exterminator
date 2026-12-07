window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.top.postMessage(event.data, 'https://app.example.com');
});
