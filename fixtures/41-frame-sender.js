const frame = document.getElementById('child');
frame.contentWindow.postMessage({ type: 'ping' }, 'https://child.example.com');
