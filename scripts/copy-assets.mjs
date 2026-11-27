// PDF 出力用の日本語フォントを public/fonts にコピー（リポジトリには含めない）
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
const dir = 'public/fonts';
mkdirSync(dir, { recursive: true });
const src = 'node_modules/@expo-google-fonts/noto-sans-jp';
for (const [from, to] of [
  ['400Regular/NotoSansJP_400Regular.ttf', 'NotoSansJP-Regular.ttf'],
  ['700Bold/NotoSansJP_700Bold.ttf', 'NotoSansJP-Bold.ttf'],
]) {
  if (!existsSync(`${dir}/${to}`)) copyFileSync(`${src}/${from}`, `${dir}/${to}`);
}
if (!existsSync('public/foods.sqlite')) {
  console.error('public/foods.sqlite がありません。先に `npm run build:db` を実行してください。');
  process.exit(1);
}
