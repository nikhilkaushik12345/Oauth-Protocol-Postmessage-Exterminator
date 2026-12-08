// Synthetic OAuth worker flow (proof-run target, NOT a benchmark
// fixture). No real IdP, no real tokens, no live calls. The main page
// receives the code with no origin check and posts it to a Web Worker;
// the worker exfiltrates it over the network.
// Ground truth (read from this source, before any tool runs):
//  listeners 2 (main page + worker), senders 1 (worker.postMessage,
//  no targetOrigin), leaks: network-exfiltration +
//  unguarded-listener-receipt.
const worker = new Worker('./worker.js');

window.addEventListener('message', (event) => {
  const code = event.data.code;
  worker.postMessage({ code: code });
});
