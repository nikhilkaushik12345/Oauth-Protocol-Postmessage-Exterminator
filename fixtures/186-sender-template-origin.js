// Sender targetOrigin from a template literal — DYNAMIC.
const host = 'app.example.com';
window.parent.postMessage({ token: 'SYNTHETIC_TOKEN' }, `https://${host}`);
