async function load(feature) {
  const mod = await import(`./features/${feature}/index.js`);
  return mod;
}
load('auth');
