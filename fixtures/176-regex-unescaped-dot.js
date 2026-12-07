// Regex with unescaped dots — REGEX; dots match any character.
window.addEventListener('message', (event) => {
  if (!/https:\/\/app.example.com/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
