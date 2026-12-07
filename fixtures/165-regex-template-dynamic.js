// Regex built from a template with a variable host — REGEX, unanchored.
const host = 'app.example.com';
const re = new RegExp('^https://' + host + '$');
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
