(()=>{var d=(o,e)=>()=>{try{return e||o((e={exports:{}}).exports,e),e.exports}catch(s){throw e=0,s}};var n=d(()=>{var r=new Worker("./worker.js");window.addEventListener("message",o=>{let e=o.data.code;r.postMessage({code:e})})});n();})();
//# sourceMappingURL=bundle.js.map
