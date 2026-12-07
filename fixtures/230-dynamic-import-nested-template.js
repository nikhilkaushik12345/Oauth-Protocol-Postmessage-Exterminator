const DIR = './handlers';
async function load() {
  const mod = await import(`./${DIR}/auth.js`);
  return mod;
}
load();
