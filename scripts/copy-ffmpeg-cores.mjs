import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const targets = [
  {
    src: path.join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm'),
    dest: path.join(root, 'public', 'ffmpeg'),
  },
  {
    src: path.join(root, 'node_modules', '@ffmpeg', 'core-mt', 'dist', 'esm'),
    dest: path.join(root, 'public', 'ffmpeg-mt'),
  },
];

for (const { src, dest } of targets) {
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(dest, { recursive: true });
  for (const file of fs.readdirSync(src)) {
    fs.copyFileSync(path.join(src, file), path.join(dest, file));
  }
}
