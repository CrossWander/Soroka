// The app's IPC for its own pages, typed by the channel contract (src/shared/ipc.ts). window.bridge comes from the
// preload (src/preload.ts), which lets only the contract's names through.
import type { Channel, EventName, Events, Invoke } from '../../src/shared/ipc';

declare global {
  interface Window { bridge: { invoke(channel: string, ...args: unknown[]): Promise<unknown>; on(event: string, fn: (payload: unknown) => void): void } }
}
export const invoke = <C extends Channel>(channel: C, ...args: Parameters<Invoke[C]>) =>
  window.bridge.invoke(channel, ...args) as Promise<Awaited<ReturnType<Invoke[C]>>>;
export const on = <E extends EventName>(event: E, fn: (payload: Events[E]) => void) => window.bridge.on(event, fn as (payload: unknown) => void);
export const errorText = (e: unknown) => String((e as Error)?.message ?? e);
