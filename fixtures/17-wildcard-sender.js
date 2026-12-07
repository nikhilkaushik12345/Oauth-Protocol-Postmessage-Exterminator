// Fixture: sender with wildcard targetOrigin.
const payload = { token: 'synthetic-test-value' };
window.opener.postMessage(payload, '*');
