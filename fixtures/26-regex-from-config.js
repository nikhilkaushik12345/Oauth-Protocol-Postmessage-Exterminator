const ORIGIN_PATTERN = '^https://app\\.example\\.com$';
const re = new RegExp(ORIGIN_PATTERN);
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  fetch('/ok');
});
