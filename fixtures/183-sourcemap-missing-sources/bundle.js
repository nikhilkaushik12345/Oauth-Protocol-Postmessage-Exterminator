window.addEventListener('message',function(e){if(e.origin!=='https://app.example.com')return;  window.parent.postMessage(event.data, 'https://app.example.com');
});
//# sourceMappingURL=bundle.js.map
