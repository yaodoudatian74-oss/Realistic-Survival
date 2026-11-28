// Android(APK)用：ゲーム本体のファイルだけを www/ にコピーする
import fs from 'node:fs';
fs.rmSync('www', { recursive: true, force: true });
fs.mkdirSync('www', { recursive: true });
for (const p of ['index.html', 'manifest.webmanifest', 'icon.svg', 'sw.js', 'src', 'vendor']) fs.cpSync(p, `www/${p}`, { recursive: true });
console.log('www/ を作成しました');
