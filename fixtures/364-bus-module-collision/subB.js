// v10 fixture 364: subscriber on busB — emitterB never validates.
import { bus } from './busB.js';
bus.on('auth', (event) => {
  document.body.innerHTML = event.data.html;
});
