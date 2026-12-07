const code = "if (event.origin !== 'https://app.example.com') return;";
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
