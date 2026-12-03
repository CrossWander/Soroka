// electron test/ui/compare.cjs <dirA> <dirB>: per PNG of dirA, the pixels that differ in its namesake in dirB. Exit 1 if any.
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
app.whenReady().then(() => {
  const [a, b] = process.argv.slice(2).map(p => path.resolve(p));
  let bad = 0;
  for (const f of fs.readdirSync(a).filter(f => f.endsWith('.png')).sort()) {
    const A = nativeImage.createFromPath(path.join(a, f)), B = nativeImage.createFromPath(path.join(b, f));
    if (B.isEmpty()) { console.log(`MISSING ${f}`); bad++; continue; }
    const sa = A.getSize(), sb = B.getSize();
    if (sa.width !== sb.width || sa.height !== sb.height) { console.log(`SIZE ${f} ${sa.width}x${sa.height} vs ${sb.width}x${sb.height}`); bad++; continue; }
    const pa = A.toBitmap(), pb = B.toBitmap();
    let diff = 0;
    for (let i = 0; i < pa.length; i += 4) if (pa[i] !== pb[i] || pa[i + 1] !== pb[i + 1] || pa[i + 2] !== pb[i + 2]) diff++;
    console.log(`${diff ? 'DIFF' : 'same'} ${f}${diff ? ` ${diff} px` : ''}`);
    if (diff) bad++;
  }
  app.exit(bad ? 1 : 0);
});
