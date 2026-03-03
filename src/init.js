#!/usr/bin/env node
import fs from 'fs/promises';
import path from 'path';

async function copyIfMissing(from, to) {
  try {
    await fs.access(to);
    return false;
  } catch {
    const content = await fs.readFile(from, 'utf8');
    await fs.writeFile(to, content, 'utf8');
    return true;
  }
}

export async function runInit() {
  const root = process.cwd();
  const projectRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

  await fs.mkdir(path.join(root, 'config'), { recursive: true });
  await fs.mkdir(path.join(root, 'data'), { recursive: true });

  const envCreated = await copyIfMissing(path.join(projectRoot, '.env.example'), path.join(root, '.env'));
  const appsCreated = await copyIfMissing(path.join(projectRoot, 'config', 'apps.example.json'), path.join(root, 'config', 'apps.json'));

  console.log(`Init complete in ${root}`);
  console.log(envCreated ? 'Created .env from .env.example' : '.env already exists');
  console.log(appsCreated ? 'Created config/apps.json from template' : 'config/apps.json already exists');
  console.log('Next: edit .env and config/apps.json, then run `npx playstore-review-responder validate`');
}
