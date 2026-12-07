// String.match with an anchored regex — REGEX.
window.addEventListener('message', (event) => {
  if (!event.origin.match(/^https:\/\/app\.example\.com$/)) return;
  document.body.innerHTML = event.data.html;
});
