window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.opener.postMessage(event.data, '*');
});
