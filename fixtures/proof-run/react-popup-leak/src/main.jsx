import React from 'react';
import { createRoot } from 'react-dom/client';

// Synthetic OAuth popup (proof-run target, NOT a benchmark fixture).
// No real IdP, no real tokens, no live calls. Two shapes the 337-339
// bundles do not cover:
//  (a) an UNGUARDED listener that echoes the credential-bearing URL to
//      the opener wildcard (Dirty Dance gadget 1);
//  (b) a callback-param code forwarded to the opener wildcard.
// Ground truth (read from this source, before any tool runs):
//  listeners 1 (PopupEcho onTrigger, no origin check),
//  senders 2 (both wildcard), leaks: url-echo-send + wildcard-send +
//  unguarded-listener-receipt.
function PopupEcho() {
  React.useEffect(() => {
    function onTrigger(event) {
      window.opener.postMessage({ url: window.location.href }, '*');
    }
    window.addEventListener('message', onTrigger);
    return () => window.removeEventListener('message', onTrigger);
  }, []);
  return <div>popup</div>;
}

function CodeForward() {
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) {
      window.opener.postMessage({ type: 'code', code: code }, '*');
    }
  }, []);
  return <div>forwarding</div>;
}

createRoot(document.getElementById('root')).render(
  <div><PopupEcho /><CodeForward /></div>,
);
