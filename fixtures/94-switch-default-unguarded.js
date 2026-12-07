// Switch on origin: the default branch runs without a check.
window.addEventListener('message', (event) => {
  switch (event.origin) {
    case 'https://app.example.com':
      break;
    default:
      document.body.innerHTML = event.data.html;
      break;
  }
});
