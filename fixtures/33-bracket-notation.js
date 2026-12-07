window['addEventListener']('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
