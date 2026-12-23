// The face detector runs on the candidate's device. Its files are served from this site, not from a third party.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const source = join(dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision')), 'wasm');
const target = join(import.meta.dirname, '..', 'public', 'mediapipe');
mkdirSync(target, { recursive: true });
for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(join(source, file), join(target, file));
}
