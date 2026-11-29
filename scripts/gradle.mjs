// android 폴더의 Gradle 을 운영체제에 맞게 실행한다.
//   node scripts/gradle.mjs bundleRelease
// Windows 는 gradlew.bat, Mac 과 Linux 는 gradlew 를 쓴다.

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const isWindows = process.platform === 'win32';
const androidDir = resolve('android');
const gradlew = resolve(androidDir, isWindows ? 'gradlew.bat' : 'gradlew');

const result = spawnSync(`"${gradlew}"`, process.argv.slice(2), {
  cwd: androidDir,
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);
