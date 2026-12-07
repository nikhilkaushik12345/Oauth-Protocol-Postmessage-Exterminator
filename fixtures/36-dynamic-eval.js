const code = "window.addEventListener('message', (e) => { window.parent.postMessage(e.data, '*'); });";
eval(code);
