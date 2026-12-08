// v10 fixture 364: subscriber on busA — inherits emitterA's EXACT.
import { bus } from './busA.js';
bus.on('auth', (event) => {
  document.body.innerHTML = event.data.html;
});
