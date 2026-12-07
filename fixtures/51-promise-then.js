// Fixture: Promise.then continuation after guard.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  Promise.resolve(event.data).then((payload) => {
    window.parent.postMessage(payload, 'https://app.example.com');
  });
});
