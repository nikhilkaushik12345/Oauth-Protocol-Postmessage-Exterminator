// Fixture: sender with a dynamic targetOrigin variable.
const target = window.location.origin;
window.parent.postMessage({ type: 'ready' }, target);
