window.addEventListener('message', (evt) => {
  if (evt.origin !== 'https://app.example.com') return;
  window.parent.postMessage(evt.data, 'https://app.example.com');
});
