import { readFile } from 'node:fs/promises';

const packageJsonUrl = new URL('../../packages/hear-my-site/package.json', import.meta.url);
const packageJson = JSON.parse(await readFile(packageJsonUrl, 'utf8'));

const expectedRepository = 'JacobLinCool/Hear-My-Site';
const expectedRepositoryUrl = `git+https://github.com/${expectedRepository}.git`;
const expectedRegistry = 'https://registry.npmjs.org/';

const requiredContext = {
  GITHUB_EVENT_NAME: 'release',
  GITHUB_REF_TYPE: 'tag',
  GITHUB_REPOSITORY: expectedRepository,
};

for (const [name, expected] of Object.entries(requiredContext)) {
  const actual = process.env[name];
  if (actual !== expected) {
    throw new Error(`${name} must be ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}.`);
  }
}

if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(packageJson.version)) {
  throw new Error(`Only stable semantic versions can be published, received ${JSON.stringify(packageJson.version)}.`);
}

const expectedTag = `v${packageJson.version}`;
if (process.env.GITHUB_REF_NAME !== expectedTag) {
  throw new Error(
    `Release tag must exactly match the package version: expected ${expectedTag}, received ${process.env.GITHUB_REF_NAME}.`,
  );
}

if (packageJson.name !== 'hear-my-site') {
  throw new Error(`Unexpected package name ${JSON.stringify(packageJson.name)}.`);
}

if (packageJson.repository?.url !== expectedRepositoryUrl) {
  throw new Error(
    `repository.url must be ${JSON.stringify(expectedRepositoryUrl)}, received ${JSON.stringify(packageJson.repository?.url)}.`,
  );
}

if (packageJson.publishConfig?.registry !== expectedRegistry) {
  throw new Error(
    `publishConfig.registry must be ${JSON.stringify(expectedRegistry)}, received ${JSON.stringify(packageJson.publishConfig?.registry)}.`,
  );
}

if (packageJson.publishConfig?.access !== 'public') {
  throw new Error('publishConfig.access must be "public".');
}

console.log(`Release metadata verified for ${packageJson.name}@${packageJson.version}.`);
