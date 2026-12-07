// original.js (original source)
window.addEventListener('message', function (event) {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
