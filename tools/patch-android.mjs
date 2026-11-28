// Androidプロジェクトの設定：カメラ（QRコード読み取り）・横画面・全画面・バージョン
import fs from 'node:fs';
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let m = fs.readFileSync(manifestPath, 'utf8');
if (!m.includes('android.permission.CAMERA')) m = m.replace('<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application');
m = m.replace(/android:screenOrientation="[^"]*"/, '').replace('<activity', '<activity android:screenOrientation="sensorLandscape"');
fs.writeFileSync(manifestPath, m);
const version = (process.env.APP_VERSION || '1.0.0').replace(/^v/, '');
const gradlePath = 'android/app/build.gradle';
let g = fs.readFileSync(gradlePath, 'utf8');
g = g.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`).replace(/versionCode\s+\d+/, `versionCode ${Number(process.env.GITHUB_RUN_NUMBER || 1)}`);
fs.writeFileSync(gradlePath, g);
console.log('Android設定を更新しました', version);
