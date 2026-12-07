(()=>{var n={handlers:{},on(e,t){this.handlers[e]=t},emit(e,t){let o=this.handlers[e];o&&o(t)}};window.addEventListener("message",e=>{e.origin==="https://app.example.com"&&n.emit("auth",e)});n.on("auth",e=>{document.body.innerHTML=e.data.html});function i(){window.opener.postMessage({type:"sdk-ready"},"https://app.example.com")}})();
//# sourceMappingURL=bundle.js.map
