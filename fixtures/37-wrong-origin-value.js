window.addEventListener('message', (event) => {
  if (window.location.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
