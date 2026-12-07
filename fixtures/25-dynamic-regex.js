const host = 'app.example.com';
const re = new RegExp('^https://' + host + '$');
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
