// check-apk-workflow.mjs — sanity workflow android-apk.yml без GitHub:
// нет secrets.* в `if` (Invalid workflow file), гейты release — по env,
// отступы — пробелы, секреты объявлены в env job'а ровно один раз.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const p = join(__dirname, '..', '.github', 'workflows', 'android-apk.yml');
const lines = readFileSync(p, 'utf-8').split('\n');
const fails = [];

lines.forEach((l, i) => {
  if (/^\s*if:.*secrets\./.test(l)) fails.push(`L${i + 1}: secrets в if: ${l.trim()}`);
  if (/\t/.test(l)) fails.push(`L${i + 1}: таб в YAML`);
});

const text = lines.join('\n');
const gates = (text.match(/if:\s*\$\{\{\s*env\.ANDROID_KEYSTORE_BASE64 != ''\s*\}\}/g) || []).length;
if (gates !== 5) fails.push(`гейтов release по env: ${gates}, ждали 5 (restore, assemble, verify, AAB, APK)`);
// Подпись проверяется apksigner'ом, а не «Gradle сказал success»: release-APK
// без сертификата не должен доехать до релиза (телефон увидит это первым).
if (!/name:\s*Verify debug APK signature/.test(text)) {
  fails.push('build не проверяет подпись debug APK (apksigner verify)');
}
if (!/name:\s*Verify release APK signature/.test(text)) {
  fails.push('release не проверяет подпись release APK (apksigner verify)');
}
if (!/apksigner"\s+verify\s+--verbose\s+--print-certs/.test(text)) {
  fails.push('verify-шаги не вызывают apksigner verify --print-certs');
}
// Публикация без успешного release (и без app-release.apk в артефактах)
// означала бы «релиз не подписан» — такой запуск обязан падать.
if (!/needs\.release\.result\s*==\s*'success'/.test(text)) {
  fails.push('publish не требует успешный release — возможен релиз без подписанного APK');
}
if (!/artifacts-signed\/app-release\.apk/.test(text)) {
  fails.push('publish не проверяет наличие подписанного app-release.apk');
}
const decl = (text.match(/ANDROID_KEYSTORE_BASE64:\s*\$\{\{\s*secrets\.ANDROID_KEYSTORE_BASE64\s*\}\}/g) || []).length;
if (decl !== 2) fails.push(`объявлений секрета в env: ${decl}, ждали 2 (build + release)`);

// Обе сборки обязаны брать один и тот же стабильный ключ: debug-APK,
// подписанный одноразовым keystore раннера, нельзя обновить поверх.
{
  const restores = (text.match(/name:\s*Restore keystore/g) || []).length;
  if (restores !== 2) fails.push(`восстановлений keystore: ${restores}, ждали 2 (build + release)`);
  if (!/Guard signing secrets/.test(text)) fails.push('в build нет проверки наличия секретов подписи');
  // Облако: без VITE_SUPABASE_* APK выходит с «Облако не настроено» и синк
  // молча не работает — сборка обязана падать, а не притворяться рабочей.
  if (!/Guard cloud secrets/.test(text)) fails.push('нет проверки наличия Supabase-секретов (Guard cloud secrets)');
  for (const s of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_CRYPTO_KEY']) {
    if (!new RegExp(`${s}:\\s*\\$\\{\\{\\s*secrets\\.${s}\\s*\\}\\}`).test(text)) {
      fails.push(`workflow не прокидывает ${s} из secrets`);
    }
  }
}

// Контракт с android/app/build.gradle: workflow обязан класть keystore
// ровно туда, откуда gradle читает (rootProject = android/):
//   android/keystore.properties (ключи storeFile/storePassword/keyAlias/keyPassword)
//   + android/app/he-release.keystore (storeFile склеивается как app/<имя>).
const gradle = readFileSync(join(__dirname, '..', 'android', 'app', 'build.gradle'), 'utf-8');
if (!gradle.includes("rootProject.file('keystore.properties')")) {
  fails.push('build.gradle больше не читает android/keystore.properties');
}
if (!gradle.includes('rootProject.file("app/${ksProps[')) {
  fails.push('build.gradle больше не склеивает storeFile как app/<имя>');
}
for (const frag of [
  'android/app/he-release.keystore',
  'android/keystore.properties',
  'storeFile=he-release.keystore',
  'storePassword=%s',
  'keyAlias=%s',
  'keyPassword=%s',
]) {
  if (!text.includes(frag)) fails.push(`workflow не пишет ${frag}`);
}
if (!text.includes('timeout-minutes:')) fails.push('нет timeout-minutes у job’ов');

// SDK coherence: workflow ставит платформу = compileSdk из variables.gradle,
// иначе сборка падает на несоответствии SDK (зелёный ран гарантирован).
{
  const vars = readFileSync(join(__dirname, '..', 'android', 'variables.gradle'), 'utf-8');
  const m = vars.match(/compileSdkVersion\s*=\s*(\d+)/);
  if (!m) fails.push('variables.gradle без compileSdkVersion');
  else if (!text.includes(`platforms;android-${m[1]}`)) {
    fails.push(`workflow не ставит platforms;android-${m[1]} (compileSdk ${m[1]})`);
  }
  if (!text.includes('actions/setup-java@v4') || !text.includes('java-version: 21')) {
    fails.push('workflow без JDK 21 (нужен для AGP 8.x)');
  }
}

// Экшены установки SDK: официального actions/setup-android не существует
// (Invalid: "Unable to resolve action actions/setup-android, repository not found") —
// во всех job'ах обязан быть android-actions/setup-android.
{
  const bad = (text.match(/uses:\s*actions\/setup-android@[^\s]+/g) || []).length;
  if (bad > 0) fails.push(`actions/setup-android (не существует): ${bad} шт — нужен android-actions/setup-android`);
  const good = (text.match(/uses:\s*android-actions\/setup-android@[^\s]+/g) || []).length;
  if (good !== 2) fails.push(`android-actions/setup-android: ${good}, ждали 2 (build + release)`);
}

// Java: преждевременный конец блочного комментария (звездочка-слэш внутри,
// как было system_accent1_*/accent2_*) роняет compileDebugJavaWithJavac.
// Вырезаем строки, затем блочные комменты — остаток */ это баг.
{
  const javaRoot = join(__dirname, '..', 'android', 'app', 'src', 'main', 'java');
  const walk = (dir) => {
    let out = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) out = out.concat(walk(p));
      else if (e.name.endsWith('.java')) out.push(p);
    }
    return out;
  };
  for (const f of walk(javaRoot)) {
    const src = readFileSync(f, 'utf-8')
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    if (src.includes('*/')) fails.push(`stray */ в ${f} (комментарий закрыт досрочно)`);
  }
}

// mergeDebugResources падает на дублях: одно имя — один ресурс.
// Проверяем values/*.xml (color/string/style/...) — именно так словили
// дубль ic_launcher_background (colors.xml vs ic_launcher_background.xml).
{
  const seen = new Map();
  for (const f of readdirSync(join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'values'))) {
    if (!f.endsWith('.xml')) continue;
    const body = readFileSync(join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'values', f), 'utf-8');
    for (const m of body.matchAll(/<(color|string|style|dimen|bool|integer|array)\s+name="([^"]+)"/g)) {
      const key = `${m[1]}/${m[2]}`;
      if (seen.has(key)) fails.push(`duplicate resource ${key}: ${seen.get(key)} + ${f}`);
      else seen.set(key, f);
    }
  }
}

// 10. Артефакты локальной сборки не должны попасть в git (регенерит CI).
{
  const gi = readFileSync(join(__dirname, '..', '.gitignore'), 'utf-8');
  for (const pat of ['dist-native/', 'web-bundle', 'android/assets/']) {
    if (!gi.includes(pat)) fails.push(`.gitignore без ${pat}`);
  }
}

// Публикация обязана работать и для ручной сборки (workflow_dispatch):
// раньше publish был привязан к refs/tags/v*, а у ручного запуска ref =
// refs/heads/main → job молча пропускался и релиз не появлялся.
{
  if (!/needs:\s*\[prepare,\s*build,\s*release\]/.test(text)) {
    fails.push('publish не зависит от prepare (нет единой версии для ручной сборки)');
  }
  if (!/needs\.prepare\.outputs\.publish\s*==\s*'true'/.test(text)) {
    fails.push('publish не учитывает workflow_dispatch (ручная сборка снова не публикуется)');
  }
  if (/if:.*startsWith\(github\.ref,\s*'refs\/tags\/v'\)/.test(text)) {
    fails.push('publish снова привязан только к тегам — ручная сборка пропустит публикацию');
  }
  if (!text.includes('TAG: ${{ needs.prepare.outputs.tag }}')) {
    fails.push('publish берёт TAG не из prepare (на ручном запуске github.ref_name = main)');
  }
  if (!/--target\s+"?\$GITHUB_SHA"?/.test(text)) {
    fails.push('gh release create без --target: ручной релиз создаст тег не на собранном коммите');
  }
  if (!/scripts\/apk-version\.mjs resolve/.test(text)) {
    fails.push('prepare не считает версию через scripts/apk-version.mjs');
  }
  const applies = (text.match(/scripts\/apk-version\.mjs apply/g) || []).length;
  if (applies !== 2) {
    fails.push(`apk-version.mjs apply: ${applies}, ждали 2 (build + release) — versionName должен совпасть с тегом`);
  }
}

if (fails.length > 0) {
  console.error('[check-apk-workflow] FAIL:');
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.');
