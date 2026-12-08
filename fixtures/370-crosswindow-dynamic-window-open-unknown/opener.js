// v11 fixture 370 (PINNED): window.open URL comes from a function
// parameter — statically unresolvable, so NO window edge is stitched
// and no cross-window chain is claimed. The send is still recorded;
// the missing chain is an honest UNKNOWN, never a guessed link.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
function openTarget(url) {
  const w = window.open(url, 'oauth');
  w.postMessage({ code: code }, '*');
}
openTarget(getTargetUrl());
