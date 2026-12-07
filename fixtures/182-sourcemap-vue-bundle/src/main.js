// main.js (original source)
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', function (event) {
  if (!ALLOWED.includes(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
