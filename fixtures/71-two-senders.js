// Fixture: two senders — one static, one wildcard.
window.parent.postMessage({ type: 'ready' }, 'https://app.example.com');
window.top.postMessage({ type: 'broadcast' }, '*');
