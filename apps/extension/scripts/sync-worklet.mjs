import { copyFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(
  new URL('../../../packages/hear-my-site/dist/audio-worklet.js', import.meta.url),
);
const target = fileURLToPath(new URL('../public/audio-worklet.js', import.meta.url));

await mkdir(dirname(target), { recursive: true });
await copyFile(source, target);
