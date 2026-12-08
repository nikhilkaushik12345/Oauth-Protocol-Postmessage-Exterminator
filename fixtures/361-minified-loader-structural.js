// v10 fixture 361: minified loader — role found structurally.
// The name is stripped (a, e), but the shape survives: a function
// reading a request.url searchParams for code/state IS a loader.
export async function a({ request: e }) {
  const t = new URL(e.url).searchParams;
  return { code: t.get('code'), state: t.get('state') };
}
