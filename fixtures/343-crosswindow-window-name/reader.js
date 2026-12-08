// v10 fixture 343: reader half — reads window.name, forwards wildcard.
const carried = window.name;
window.parent.postMessage({ url: carried }, '*');
