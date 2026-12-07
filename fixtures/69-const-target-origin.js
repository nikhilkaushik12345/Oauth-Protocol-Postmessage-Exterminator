// Fixture: targetOrigin from a const — classified DYNAMIC (const not resolved).
const ORIGIN = 'https://app.example.com';
window.parent.postMessage({ type: 'ready' }, ORIGIN);
