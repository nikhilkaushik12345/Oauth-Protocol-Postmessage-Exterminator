// Regex built from a config string with the case-insensitive flag.
const PATTERN = '^https://app\\.example\\.com$';
const re = new RegExp(PATTERN, 'i');
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
