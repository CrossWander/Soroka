// The picker opens at once with the list read earlier in the call; the fresh one comes seconds later. It changes the pictures
// in place and adds the new windows at the end: a closed window stays where it was, greyed (gone), so no row moves under the cursor.
import type { ShareSource } from '../../src/shared/windows';

export type Shown = ShareSource & { gone?: boolean };
export function mergeShare(shown: Shown[], fresh: ShareSource[]): Shown[] {
  const now = new Map(fresh.map(s => [s.id, s]));
  const known = new Set(shown.map(s => s.id));
  return [...shown.map(s => now.get(s.id) ?? { ...s, gone: true }), ...fresh.filter(s => !known.has(s.id))];
}
