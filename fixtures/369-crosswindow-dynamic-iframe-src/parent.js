// v11 fixture 369: iframe src built from consts — no single string
// literal names the child page, so the edge exists ONLY through the
// const fixpoint. The parent posts the code into the frame wildcard.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const NAME = 'chil' + 'd';
const CHILD_URL = '/' + NAME + '.html';
const frame = document.createElement('iframe');
frame.src = CHILD_URL;
document.body.appendChild(frame);
frame.contentWindow.postMessage({ code: code }, '*');
