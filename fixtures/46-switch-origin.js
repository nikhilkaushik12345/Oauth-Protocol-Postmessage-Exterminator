// Fixture: switch on event.origin — no binary/call validation expression.
window.addEventListener('message', (event) => {
  switch (event.origin) {
    case 'https://app.example.com':
      window.parent.postMessage(event.data, 'https://app.example.com');
      break;
    default:
      break;
  }
});
