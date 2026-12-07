// Dynamic import whose module handles the message.
import('./handler.js').then((m) => {
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com') return;
    m.handle(event.data);
  });
});
