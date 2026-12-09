// Menyiapkan nomor versi untuk build APK release.
//
// Aturan bawaan: bila versi di app.json sudah pernah dirilis (ada tag git `v<versi>`), naikkan
// patch (0.2.0 → 0.2.1) dan `android.versionCode` + 1. Bila belum dirilis, versi dipakai apa
// adanya, jadi versi yang sengaja dinaikkan dengan tangan (misalnya 0.2.0) tidak terlewat.
//
//   node scripts/naik-versi.mjs           # aturan bawaan
//   node scripts/naik-versi.mjs minor     # paksa naik minor (0.2.3 → 0.3.0), juga major
//   node scripts/naik-versi.mjs --cek     # hanya tampilkan rencana, tanpa mengubah file
//
// Skrip ini tidak membuat commit atau tag. Setelah APK jadi, commit perubahan versinya dan
// beri tag `v<versi>` supaya build berikutnya tahu versi ini sudah dirilis.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dryRun = args.includes('--cek');
const level = args.find((a) => ['patch', 'minor', 'major'].includes(a));
const unknown = args.filter((a) => a !== '--cek' && a !== level);
if (unknown.length) {
  console.error(`Argumen tidak dikenal: ${unknown.join(' ')}. Pakai patch, minor, major, atau --cek.`);
  process.exit(1);
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);

/** Versi berikutnya untuk `level`; `null` berarti versi sekarang dipakai apa adanya. */
function nextVersion(version, released, forced) {
  const parts = version.split('.').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
    throw new Error(`Versi "${version}" bukan format x.y.z`);
  }
  const [major, minor, patch] = parts;
  if (forced === 'major') return `${major + 1}.0.0`;
  if (forced === 'minor') return `${major}.${minor + 1}.0`;
  if (forced === 'patch' || released) return `${major}.${minor}.${patch + 1}`;
  return null;
}

function isReleased(version) {
  const out = execFileSync('git', ['tag', '--list', `v${version}`], { encoding: 'utf8' });
  return out.trim() !== '';
}

const app = readJson('app.json');
const current = app.expo.version;
const code = app.expo.android?.versionCode;
if (!Number.isInteger(code)) {
  console.error('app.json belum punya expo.android.versionCode berupa bilangan bulat.');
  process.exit(1);
}

const released = isReleased(current);
const next = nextVersion(current, released, level);

if (!next) {
  console.log(`Versi ${current} (versionCode ${code}) belum dirilis, dipakai apa adanya.`);
  process.exit(0);
}

const nextCode = code + 1;
console.log(
  `${released ? `v${current} sudah dirilis. ` : ''}Versi naik: ${current} → ${next}, ` +
    `versionCode ${code} → ${nextCode}.${dryRun ? ' (cek saja, file tidak diubah)' : ''}`,
);
if (dryRun) process.exit(0);

app.expo.version = next;
app.expo.android.versionCode = nextCode;
writeJson('app.json', app);

const pkg = readJson('package.json');
pkg.version = next;
writeJson('package.json', pkg);

const lock = readJson('package-lock.json');
lock.version = next;
if (lock.packages?.['']) lock.packages[''].version = next;
writeJson('package-lock.json', lock);

console.log(`Setelah APK jadi: commit "chore: rilis v${next}" lalu buat tag v${next}.`);
