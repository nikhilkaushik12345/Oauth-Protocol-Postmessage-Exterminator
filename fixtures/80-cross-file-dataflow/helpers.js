// Helpers: step1 delegates to step2, which fetches.
export function step2(payload) { return fetch('/api/apply', { method: 'POST', body: JSON.stringify(payload) }); }
export function step1(payload) { return step2(payload); }
