async function load(feature) {
  const mod = await import(`./plugins/${feature}.js`);
  return mod;
}
load('auth');
