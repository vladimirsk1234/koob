import { mkdir, copyFile, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  outfile: 'src/koob.js',
  target: ['es2020'],
  legalComments: 'none'
});

const bundled = await readFile('src/koob.js');
const gz = gzipSync(bundled).length;
console.log('Bundled src/koob.js', bundled.length, 'bytes,', gz, 'gz');
if (gz > 220 * 1024) {
  console.error('Bundle exceeds the 200 KB gzip budget');
  process.exit(1);
}

async function emit(root) {
  await mkdir(root, { recursive: true });
  await copyFile('index.html', resolve(root, 'index.html'));
  await mkdir(resolve(root, 'src'), { recursive: true });
  await copyFile('src/style.css', resolve(root, 'src/style.css'));
  await copyFile('src/koob.js', resolve(root, 'src/koob.js'));
  await cp('src/fonts', resolve(root, 'src/fonts'), { recursive: true });
}

const release = resolve('release/koob-html5');
await rm('release', { recursive: true, force: true });
await emit(release);

await rm('dist', { recursive: true, force: true });
await emit('dist');

const zip = spawnSync('zip', ['-qr', '../koob-html5.zip', '.'], { cwd: release, stdio: 'inherit' });
if (zip.status !== 0) {
  console.error('Could not write release/koob-html5.zip');
  process.exit(zip.status || 1);
}
console.log('Built release/koob-html5 and release/koob-html5.zip');
void writeFile;
