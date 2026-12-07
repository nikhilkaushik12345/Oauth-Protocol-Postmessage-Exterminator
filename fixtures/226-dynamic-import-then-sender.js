import('./sender.js').then(() => {
  window.parent.postMessage('ready', 'https://app.example.com');
});
