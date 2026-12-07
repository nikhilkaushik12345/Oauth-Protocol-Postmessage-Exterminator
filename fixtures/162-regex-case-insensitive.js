// Anchored regex with the i flag — REGEX, anchored.
window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$/i.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
