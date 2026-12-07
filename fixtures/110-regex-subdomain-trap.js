// Unanchored regex: matches app.example.com.evil.example.com.
window.addEventListener('message', (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
