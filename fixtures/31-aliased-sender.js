const pm = window.parent.postMessage;
pm({ type: 'hello' }, 'https://app.example.com');
