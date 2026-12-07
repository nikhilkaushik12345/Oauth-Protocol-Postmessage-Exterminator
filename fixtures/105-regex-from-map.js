// Regex pattern looked up from a Map, then tested against the origin.
const PATTERNS = new Map([['app', '^https://app\\.example\\.com$']]);
const re = new RegExp(PATTERNS.get('app'));
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
