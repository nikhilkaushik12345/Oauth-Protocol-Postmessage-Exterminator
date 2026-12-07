// Fixture: sender with static targetOrigin to parent.
window.parent.postMessage({ type: 'ready' }, 'https://app.example.com');
