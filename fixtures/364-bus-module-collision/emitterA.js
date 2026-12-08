// v10 fixture 364: guarded emitter on busA.
import { bus } from './busA.js';
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event);
});
