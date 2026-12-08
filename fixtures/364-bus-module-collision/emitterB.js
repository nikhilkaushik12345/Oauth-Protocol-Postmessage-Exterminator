// v10 fixture 364: unguarded emitter on busB.
import { bus } from './busB.js';
window.addEventListener('message', (event) => {
  bus.emit('auth', event);
});
