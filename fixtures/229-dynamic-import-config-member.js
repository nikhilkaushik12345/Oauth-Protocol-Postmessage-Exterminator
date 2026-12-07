const CFG = { mod: './auth.js' };
async function load() {
  const mod = await import(CFG.mod);
  return mod;
}
load();
