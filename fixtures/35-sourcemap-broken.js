window.addEventListener('message', (e) => { if (e.origin !== 'https://app.example.com') return; window.parent.postMessage(e.data, 'https://app.example.com'); });
//# sourceMappingURL=missing.js.map
