// Whose program listens on a port of this computer: an Ollama not running leaves its port to any program, another user's too.
// Windows' own list of listeners (GetExtendedTcpTable), and the user each one's process runs as.

const V4 = 2, V6 = 23; // AF_INET, AF_INET6
let native: { table: (af: number) => Buffer; user: (pid: number) => string; me: string } | undefined;
function api() {
  const koffi = require('koffi') as typeof import('koffi');
  const ip = koffi.load('iphlpapi.dll'), k32 = koffi.load('kernel32.dll'), adv = koffi.load('advapi32.dll');
  const listeners = ip.func('uint32_t __stdcall GetExtendedTcpTable(void *table, _Inout_ uint32_t *size, bool order, uint32_t af, int cls, uint32_t reserved)');
  const open = k32.func('uintptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'), close = k32.func('bool __stdcall CloseHandle(uintptr_t h)');
  const token = adv.func('bool __stdcall OpenProcessToken(uintptr_t process, uint32_t access, _Out_ uintptr_t *token)');
  const about = adv.func('bool __stdcall GetTokenInformation(uintptr_t token, int cls, void *data, uint32_t length, _Out_ uint32_t *needed)');
  const user = (pid: number) => { // the user's SID, '' when the process is not ours to look at
    const h = open(0x1000, false, pid), t = [0]; // PROCESS_QUERY_LIMITED_INFORMATION
    if (!h) return '';
    try {
      if (!token(h, 8, t)) return ''; // TOKEN_QUERY
      const b = Buffer.alloc(256);
      try { return about(t[0], 1, b, b.length, [0]) ? b.toString('hex', 16, 24 + 4 * b[17]!) : ''; } finally { close(t[0]); } // TokenUser: a pointer and flags, then the SID itself
    } finally { close(h); }
  };
  const table = (af: number) => {
    const size = [0];
    listeners(null, size, false, af, 3, 0); // TCP_TABLE_OWNER_PID_LISTENER: first the size it needs
    const b = Buffer.alloc(size[0]! + 4096); // a listener may come in between
    size[0] = b.length;
    const code = listeners(b, size, false, af, 3, 0);
    if (code) throw new Error(`GetExtendedTcpTable: ${code}`);
    return b;
  };
  return { table, user, me: user(process.pid) };
}

// The processes that a connection to 127.0.0.1:port may reach: on this address, or on all of them
export function owners(port: number, table: (af: number) => Buffer) {
  const rows = (af: number, size: number, addr: number, portAt: number, pidAt: number, covers: (a: Buffer) => boolean) => {
    const b = table(af);
    return Array.from({ length: b.readUInt32LE(0) }, (_, i) => b.subarray(4 + i * size, 4 + (i + 1) * size))
      .filter(r => r.readUInt16BE(portAt) === port && covers(r.subarray(addr, addr + (af === V4 ? 4 : 16)))).map(r => r.readUInt32LE(pidAt));
  };
  const all = (a: Buffer) => a.every(x => !x);
  return [...rows(V4, 24, 4, 8, 20, a => all(a) || a[0] === 127), ...rows(V6, 56, 0, 20, 52, all)]; // «::» takes IPv4 too (Go listens so on 0.0.0.0)
}
// Every one of them runs as the user of this app, and there is one. What cannot be told is not theirs.
export function ownPort(port: number) {
  if (process.platform !== 'win32') return true; // built for Windows only (package.json)
  try {
    const { table, user, me } = native ??= api();
    const pids = owners(port, table);
    return !!me && pids.length > 0 && pids.every(p => user(p) === me);
  } catch { return false; }
}
