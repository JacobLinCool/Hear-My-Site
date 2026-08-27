import { execFile } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const fixture = await mkdtemp(join(tmpdir(), 'hear-my-site-pack-'));
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(packageRoot, '../..');

try {
  const stagedPackage = join(fixture, 'package');
  await mkdir(stagedPackage);
  await Promise.all([
    cp(join(packageRoot, 'dist'), join(stagedPackage, 'dist'), { recursive: true }),
    copyFile(join(packageRoot, 'LICENSE'), join(stagedPackage, 'LICENSE')),
    copyFile(join(packageRoot, 'README.md'), join(stagedPackage, 'README.md')),
    copyFile(join(packageRoot, 'package.json'), join(stagedPackage, 'package.json')),
  ]);
  const { stdout } = await exec('npm', [
    'pack',
    '--json',
    '--pack-destination',
    fixture,
  ], { cwd: stagedPackage });
  const [packed] = Object.values(JSON.parse(stdout));
  const filename = packed?.filename;
  if (typeof filename !== 'string') throw new Error('npm pack did not return a tarball name.');
  const files = packed?.files;
  if (!Array.isArray(files)) throw new Error('npm pack did not return a file manifest.');
  const shadowNote = files.find(({ path }) => path.endsWith('.shadow.md'));
  if (shadowNote) {
    throw new Error(`Packed artifact exposes internal production guidance: ${shadowNote.path}`);
  }

  const consumer = join(fixture, 'consumer');
  await mkdir(consumer);
  await writeFile(
    join(fixture, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  await exec('npm', ['install', '--ignore-scripts', join(fixture, filename)], { cwd: fixture });
  await stat(join(fixture, 'node_modules/hear-my-site/dist/index.d.ts'));
  await stat(join(fixture, 'node_modules/hear-my-site/dist/audio-worklet.js'));
  const module = await import(join(fixture, 'node_modules/hear-my-site/dist/index.js'));
  if (typeof module.createHearMySite !== 'function') {
    throw new Error('Packed ESM entry does not export createHearMySite.');
  }
  const source = await readFile(
    join(fixture, 'node_modules/hear-my-site/dist/index.js'),
    'utf8',
  );
  if (!source.includes('audio-worklet.js?no-inline')) {
    throw new Error('Packed ESM entry does not preserve its non-inline AudioWorklet asset URL.');
  }
  await writeFile(
    join(consumer, 'index.ts'),
    [
      "import { createHearMySite, type HearMySite } from 'hear-my-site';",
      "import { TranscriptionSession } from 'hear-my-site/adapter';",
      "const pending: Promise<HearMySite> = createHearMySite({ options: { mode: 'VERBATIM' } });",
      "const worklet = new URL('hear-my-site/audio-worklet.js', import.meta.url);",
      'void pending;',
      'void TranscriptionSession;',
      'void worklet;',
    ].join('\n'),
  );
  await writeFile(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: 'ES2024',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        lib: ['ES2024', 'DOM'],
        types: [],
      },
      include: ['index.ts'],
    }),
  );
  const tsc = join(repositoryRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  await exec(tsc, ['-p', join(consumer, 'tsconfig.json')], { cwd: fixture });
} finally {
  await rm(fixture, { recursive: true, force: true });
}
