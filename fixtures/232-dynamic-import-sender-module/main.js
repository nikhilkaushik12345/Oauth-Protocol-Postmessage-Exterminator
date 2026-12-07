async function go() {
  const m = await import('./sender.js');
  m.send();
}
go();
