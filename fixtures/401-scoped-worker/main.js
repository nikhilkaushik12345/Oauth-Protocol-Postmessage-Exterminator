// v14 scoped taint (worker scope): the code is posted to a Web Worker
// whose script is a separate file in this project.
// Scope transition: module:main.js -> worker:worker.js
// (worker-postMessage), then worker.js -> network (fetch).
const worker = new Worker('./worker.js');
window.addEventListener('message', (event) => {
  const code = event.data.code;
  worker.postMessage({ code: code });
});
