/**
 * Config plugin: tanda tangan APK release dengan keystore lokal milik pemilik project.
 *
 * Folder `android/` dibuat ulang oleh prebuild (CNG), jadi signing tidak ditulis tangan di
 * Gradle. Plugin ini menambah `signingConfigs.release` yang membaca properti Gradle:
 *
 *   JUALOKAL_UPLOAD_STORE_FILE, JUALOKAL_UPLOAD_KEY_ALIAS,
 *   JUALOKAL_UPLOAD_STORE_PASSWORD, JUALOKAL_UPLOAD_KEY_PASSWORD
 *
 * Simpan di `~/.gradle/gradle.properties` (di luar repo, tidak pernah di-commit). Tanpa
 * properti itu, build release jatuh ke keystore debug seperti template Expo.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// jualokal-release-signing';

const RELEASE_SIGNING = `
        release { ${MARK}
            if (project.hasProperty('JUALOKAL_UPLOAD_STORE_FILE')) {
                storeFile file(JUALOKAL_UPLOAD_STORE_FILE)
                storePassword JUALOKAL_UPLOAD_STORE_PASSWORD
                keyAlias JUALOKAL_UPLOAD_KEY_ALIAS
                keyPassword JUALOKAL_UPLOAD_KEY_PASSWORD
            }
        }`;

function applySigning(gradle) {
  if (gradle.includes(MARK)) return gradle;

  // 1. Tambah signingConfigs.release tepat setelah blok debug di dalam signingConfigs.
  const debugBlock = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
  if (!debugBlock.test(gradle)) throw new Error('withReleaseSigning: blok signingConfigs.debug tidak ditemukan');
  let out = gradle.replace(debugBlock, `$1${RELEASE_SIGNING}`);

  // 2. buildTypes.release memakai keystore release bila propertinya ada.
  const releaseType = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
  if (!releaseType.test(out)) throw new Error('withReleaseSigning: signingConfig di buildTypes.release tidak ditemukan');
  out = out.replace(
    releaseType,
    "$1signingConfig project.hasProperty('JUALOKAL_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
  );
  return out;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning: hanya mendukung build.gradle (Groovy)');
    }
    mod.modResults.contents = applySigning(mod.modResults.contents);
    return mod;
  });
};

module.exports.applySigning = applySigning;
