// Sender targetOrigin from a runtime value — DYNAMIC, never guessed static.
function getOrigin() { return 'https://app.example.com'; }
const ORIGIN = getOrigin();
window.parent.postMessage({ token: 'SYNTHETIC_TOKEN' }, ORIGIN);
