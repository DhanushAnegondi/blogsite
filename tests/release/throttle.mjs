// Network emulation over CDP for ux-laws.sh (lifted from tests/e2e/e05-loader.sh): adds <latency> ms to every request of the
// page whose url starts with <base>, for as long as this process lives (it exits by itself after 120s).
// Usage: node throttle.mjs <cdp ws url> <base url> <latency ms>
const [ws, base, latency] = process.argv.slice(2);
const sock = new WebSocket(ws);
let id = 0;
const pending = new Map();
const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    sock.send(JSON.stringify({ id, method, params, sessionId }));
  });
sock.onmessage = (m) => {
  const d = JSON.parse(m.data);
  const p = pending.get(d.id);
  if (!p) return;
  pending.delete(d.id);
  d.error ? p.rej(new Error(d.error.message)) : p.res(d.result);
};
sock.onopen = async () => {
  const { targetInfos } = await send('Target.getTargets');
  const page = targetInfos.find((t) => t.type === 'page' && t.url.startsWith(base));
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  await send('Network.enable', {}, sessionId);
  await send('Network.emulateNetworkConditions', { offline: false, latency: Number(latency), downloadThroughput: -1, uploadThroughput: -1 }, sessionId);
  console.log('THROTTLED');
};
setTimeout(() => process.exit(0), 120_000);
