// v14 scoped taint (module scope): imported forwarder — posts the code
// it receives to the opener, wildcard.
export function forward(code) {
  window.opener.postMessage({ code: code }, '*');
}
