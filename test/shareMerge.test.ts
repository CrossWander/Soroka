import { describe, expect, it } from 'vitest';
import { mergeShare } from '../web/share/merge';

// The picker opens with the list read earlier in the call; the fresh one, seconds later, must not move the rows under the cursor
const src = (id: string, thumb = 'old') => ({ id, name: id, screen: id.startsWith('screen:'), thumb, icon: '' });

describe('mergeShare', () => {
  it('updates the known ones in place, keeps their order, appends the new ones', () => {
    const got = mergeShare([src('screen:0:0'), src('window:1:0'), src('window:2:0')], [src('window:3:0', 'new'), src('window:2:0', 'new'), src('screen:0:0', 'new'), src('window:1:0', 'new')]);
    expect(got.map(s => [s.id, s.thumb, !!s.gone])).toEqual([['screen:0:0', 'new', false], ['window:1:0', 'new', false], ['window:2:0', 'new', false], ['window:3:0', 'new', false]]);
  });
  it('keeps a closed window where it was, marked gone, with its last picture', () => {
    const got = mergeShare([src('screen:0:0'), src('window:1:0'), src('window:2:0')], [src('screen:0:0', 'new'), src('window:2:0', 'new')]);
    expect(got.map(s => [s.id, s.thumb, !!s.gone])).toEqual([['screen:0:0', 'new', false], ['window:1:0', 'old', true], ['window:2:0', 'new', false]]);
  });
  it('brings a gone one back when it is there again', () => {
    expect(mergeShare([{ ...src('window:1:0'), gone: true }], [src('window:1:0', 'new')])).toEqual([src('window:1:0', 'new')]);
  });
  it('nothing shown yet: the fresh list as it is', () => {
    expect(mergeShare([], [src('screen:0:0'), src('window:1:0')])).toEqual([src('screen:0:0'), src('window:1:0')]);
  });
});
