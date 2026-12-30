// Whose program answers on a port of this computer (portOwner.ts): Ollama's gets whole chats
import net from 'node:net';
import { expect, test } from 'vitest';
import { owners, ownPort } from '../src/portOwner';

test('owners: who a connection to 127.0.0.1 may reach — this address or all of them, IPv6\'s «::» too, which takes IPv4', () => {
  const v4 = (ip: number[], port: number, pid: number) => { const r = Buffer.alloc(24); r.set(ip, 4); r.writeUInt16BE(port, 8); r.writeUInt32LE(pid, 20); return r; };
  const v6 = (last: number, port: number, pid: number) => { const r = Buffer.alloc(56); r[15] = last; r.writeUInt16BE(port, 20); r.writeUInt32LE(pid, 52); return r; };
  const table = (rows: Buffer[]) => Buffer.concat([Buffer.from([rows.length, 0, 0, 0]), ...rows, Buffer.alloc(64)]);
  const at = (af: number) => (af === 2 ? table([v4([127, 0, 0, 1], 11434, 10), v4([0, 0, 0, 0], 11434, 11), v4([192, 168, 0, 5], 11434, 12), v4([127, 0, 0, 1], 8765, 13)])
    : table([v6(0, 11434, 20), v6(1, 11434, 21)]));
  expect(owners(11434, at)).toEqual([10, 11, 20]);
  expect(owners(80, at)).toEqual([]);
});

test.runIf(process.platform === 'win32')('ownPort: a program of this user listens there; nobody, or a program of Windows\' own, is not one', async () => {
  const s = net.createServer();
  const port = await new Promise<number>(ok => s.listen(0, '127.0.0.1', () => ok((s.address() as net.AddressInfo).port)));
  expect(ownPort(port)).toBe(true);
  await new Promise(ok => s.close(ok));
  expect(ownPort(port)).toBe(false);
  expect(ownPort(135)).toBe(false); // RPC, a service of every Windows
});
