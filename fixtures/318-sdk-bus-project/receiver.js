import { bus } from './bus.js';
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event);
});
