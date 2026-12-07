// Fixture: origin validated with .match against an anchored regex.
window.addEventListener('message', (event) => {
  if (!event.origin.match(/^https:\/\/app\.example\.com$/)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
