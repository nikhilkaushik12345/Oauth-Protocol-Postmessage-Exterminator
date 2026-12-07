// Regex stored in a Map, looked up by key — REGEX.
const RE = new Map([['app', /^https:\/\/app\.example\.com$/]]);
window.addEventListener('message', (event) => {
  if (!RE.get('app').test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
