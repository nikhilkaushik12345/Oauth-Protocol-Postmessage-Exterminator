window.addEventListener('message', (event) => {
  if (event.origin !== 'https://other.example.com') return;
  window.parent.postMessage(event.data, 'https://other.example.com');
});
