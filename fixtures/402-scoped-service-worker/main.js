// v14 scoped taint (service-worker scope): the code is posted to the
// registered service worker via its controller.
// Scope transition: module:main.js -> service-worker:sw.js
// (service-worker-postMessage), then sw.js -> network (fetch).
navigator.serviceWorker.register('./sw.js');
window.addEventListener('message', (event) => {
  const code = event.data.code;
  navigator.serviceWorker.controller.postMessage({ code: code });
});
