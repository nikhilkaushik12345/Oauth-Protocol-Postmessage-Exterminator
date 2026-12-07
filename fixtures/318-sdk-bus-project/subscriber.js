import { bus } from './bus.js';
bus.on('auth', (event) => {
  document.body.innerHTML = event.data.html;
});
