const frame = window.frames['child'];
frame.postMessage('hello', 'https://app.example.com');
