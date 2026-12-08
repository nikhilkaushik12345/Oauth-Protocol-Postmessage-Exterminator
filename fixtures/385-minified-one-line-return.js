// v13: minified one-line early return — guard and sink share one line, so a
// line-only "sink after guard" test never fires. Column-aware linking marks
// the sink guarded.
window.addEventListener('message', (e) => { if (e.origin !== 'https://app.example.com') return; document.body.innerHTML = e.data.html; });
