window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const tokens = event.data.items.map((x) => x.token);
  fetch('https://api.example.com/verify?token=' + tokens[0]);
});
