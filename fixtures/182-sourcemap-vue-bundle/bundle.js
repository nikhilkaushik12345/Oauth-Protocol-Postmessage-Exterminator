const ALLOWED=['https://app.example.com'];window.addEventListener('message',function(e){if(!ALLOWED.includes(e.origin))return;window.parent.postMessage(e.data,'https://app.example.com')});
//# sourceMappingURL=bundle.js.map
