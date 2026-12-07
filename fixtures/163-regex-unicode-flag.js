// RegExp constructor with iu flags — REGEX, anchored.
const re = new RegExp('^https://app\\.example\\.com$', 'iu');
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
