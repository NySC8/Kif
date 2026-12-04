// tools/setup-native.mjs
// Creates the Android / iOS project with Capacitor, then lays our own files (native/) on top.
// Icons are GENERATED here from two source images (native/icon.png + native/icon-fg.png).
// Usage: node tools/setup-native.mjs android   |   node tools/setup-native.mjs ios
// Needs: `npm run build` first (creates www/).
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const platform = process.argv[2];
const sh = c => execSync(c, { stdio: 'inherit' });
const patch = (file, from, to) => {
  const s = readFileSync(file, 'utf8');
  if (!s.includes(from)) throw new Error('setup-native: pattern not found in ' + file + ' -> ' + from.slice(0, 60));
  writeFileSync(file, s.replace(from, to));
};
const walk = (dir, out = []) => { for (const f of readdirSync(dir)) { const p = join(dir, f); statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; };

async function androidIcons(res) {
  const dens = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
  for (const d of Object.keys(dens)) {
    const [px, fg] = dens[d], dir = `${res}/mipmap-${d}`;
    mkdirSync(dir, { recursive: true });
    const base = await sharp('native/icon.png').resize(px, px).png().toBuffer();
    const sq = Buffer.from(`<svg width="${px}" height="${px}"><rect width="${px}" height="${px}" rx="${Math.round(px * 0.22)}"/></svg>`);
    const circle = Buffer.from(`<svg width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${px / 2}"/></svg>`);
    await sharp(base).composite([{ input: sq, blend: 'dest-in' }]).png().toFile(`${dir}/ic_launcher.png`);
    await sharp(base).composite([{ input: circle, blend: 'dest-in' }]).png().toFile(`${dir}/ic_launcher_round.png`);
    await sharp('native/icon-fg.png').resize(fg, fg).png().toFile(`${dir}/ic_launcher_foreground.png`);
  }
  writeFileSync(`${res}/values/ic_launcher_background.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B2A5B</color>\n</resources>\n');

  // Notification icons: small = white silhouette of the real logo (Android requires a flat icon), large = full-colour app icon.
  const glyph = await sharp('native/icon-fg.png').trim().png().toBuffer();
  const smalls = { mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 };
  for (const d of Object.keys(smalls)) {
    const sz = smalls[d], inner = Math.round(sz * 0.86);
    const g = await sharp(glyph).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    mkdirSync(`${res}/drawable-${d}`, { recursive: true });
    await sharp({ create: { width: sz, height: sz, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: g, gravity: 'centre' }]).png().toFile(`${res}/drawable-${d}/ic_stat_kif.png`);
  }
  mkdirSync(`${res}/drawable-xxhdpi`, { recursive: true });
  await sharp('native/icon.png').resize(192, 192).png().toFile(`${res}/drawable-xxhdpi/ic_large_kif.png`);
  const splash = await sharp({ create: { width: 480, height: 800, channels: 3, background: '#EEF3FB' } }).png().toBuffer();
  for (const f of walk(res).filter(f => f.endsWith('splash.png'))) writeFileSync(f, splash);
}

if (platform === 'android') {
  if (!existsSync('android')) sh('npx cap add android');
  const A = 'android/app', M = A + '/src/main';
  mkdirSync(M + '/java/ir/kifnet/app', { recursive: true });
  cpSync('native/MainActivity.java', M + '/java/ir/kifnet/app/MainActivity.java');
  cpSync('native/SmsInboxPlugin.java', M + '/java/ir/kifnet/app/SmsInboxPlugin.java');
  cpSync('native/UpdaterPlugin.java', M + '/java/ir/kifnet/app/UpdaterPlugin.java');
  cpSync('native/kif-sideload.jks', A + '/kif-sideload.jks');
  await androidIcons(M + '/res');
  const g = A + '/build.gradle';
  if (!readFileSync(g, 'utf8').includes('kif-sideload')) {
    patch(g, 'android {', 'def kifVersionCode = Integer.parseInt(System.getenv("GITHUB_RUN_NUMBER") ?: "1") + 100\ndef kifVersionName = System.getenv("KIF_VERSION") ?: "7.0.0"\n\nandroid {');
    patch(g, 'versionCode 1', 'versionCode kifVersionCode');
    patch(g, 'versionName "1.0"', 'versionName kifVersionName');
    patch(g, '    buildTypes {\n        release {\n            minifyEnabled false',
`    signingConfigs {
        sideload {
            // Fixed key => every build is signed the same => in-place updates always work.
            storeFile file("kif-sideload.jks")
            storePassword "kifnet-sideload"
            keyAlias "kifnet"
            keyPassword "kifnet-sideload"
        }
    }
    lintOptions {
        checkReleaseBuilds false
        abortOnError false
    }
    buildTypes {
        debug { signingConfig signingConfigs.sideload }
        release {
            signingConfig signingConfigs.sideload
            minifyEnabled false`);
    patch('android/variables.gradle', 'minSdkVersion = 22', 'minSdkVersion = 21');
    const mf = M + '/AndroidManifest.xml';
    // Capacitor 5 / Cordova library declare minSdk 22; we allow Android 5.0 (API 21) explicitly.
    patch(mf, '<manifest xmlns:android="http://schemas.android.com/apk/res/android">', '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">\n    <uses-sdk tools:overrideLibrary="org.apache.cordova" />');
    patch(mf, 'android:allowBackup="true"', 'android:allowBackup="true"\n        android:usesCleartextTraffic="false"');
    // READ_SMS is added ONLY for sms builds (KIF_SMS=1). Without it, Google Play Protect does not block the install.
    const installLine = process.env.KIF_STORE === '1' ? '' : '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />';
    const smsLine = process.env.KIF_SMS === '1' ? '\n    <uses-permission android:name="android.permission.READ_SMS" />' : '';
    patch(mf, '<uses-permission android:name="android.permission.INTERNET" />',
`<uses-permission android:name="android.permission.INTERNET" />${smsLine}
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
${installLine}
    <uses-feature android:name="android.hardware.telephony" android:required="false" />`);
  }
  sh('npx cap sync android');
} else if (platform === 'ios') {
  if (!existsSync('ios')) sh('npx cap add ios');
  cpSync('native/icon.png', 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
  const plist = 'ios/App/App/Info.plist', pl = readFileSync(plist, 'utf8');
  if (!pl.includes('NSFaceIDUsageDescription')) writeFileSync(plist, pl.replace(/<\/dict>\s*<\/plist>\s*$/, '\t<key>NSFaceIDUsageDescription</key>\n\t<string>ورود سریع به کیف‌نت با چهره</string>\n</dict>\n</plist>\n'));
  sh('npx cap sync ios');
} else { console.error('usage: node tools/setup-native.mjs android|ios'); process.exit(1); }
console.log('native project ready:', platform);
