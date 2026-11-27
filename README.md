# こんだて帖

月ごとの献立表を作るアプリです。登録したレシピの栄養は、文部科学省「日本食品標準成分表（八訂）増補2023年」をもとに自動で計算します。
GitHub Actions でビルドし、GitHub Pages に公開します。データはすべてブラウザ内の SQLite WASM（OPFS）に保存され、サーバーは使いません。

- **top画面**: 年月を選ぶと日〜土の週表示になります。朝・昼・夕の献立と1日合計（エネルギー＋主要7栄養素）を表示し、目標値から±10%以上ずれた項目は赤字にします。左右の矢印かスワイプで前後の週に移ります。
- **献立入力**: 7日×3食＝21セルにレシピを追加します。量の倍率は ×0.5〜×2 です。赤字の日は「レコメンド」で、差し替え・追加・削除の候補を提示します。
- **レシピ入力**: タイトル、人数、材料と分量、手順（最大6）、サムネイルと手順写真（1280×720 WebP）、自動タグと手動タグを登録できます。A4縦1枚の PDF に出力できます。
- **栄養計算**: 次の点を考慮します。
  - 廃棄率から可食部の重量を求めます。
  - 手順文から調理法（ゆで・焼き・炒め・揚げ等）を判定し、成分表の該当データと重量変化率を使います。
  - 汁ごと食べる料理（味噌汁など）は、ゆで・煮る工程を生の値で計算します。
  - 揚げ油は計算から除き、成分表に揚げ物データが無い食材だけ吸油率で油を足します。
  - 炒め物で吸った油が二重に数えられないよう補正します。

詳細な設計は [docs/spec.md](docs/spec.md) にあります。

## 開発

```bash
pip install openpyxl
npm ci
npm run build:db   # data/raw の Excel 11 本 → public/foods.sqlite, public/foods-detail.sqlite
npm run dev
```

| コマンド | 内容 |
|---|---|
| `npm test` | 栄養計算のユニットテスト（実データ使用、Vitest） |
| `npm run build` | 本番ビルド（`dist/`） |
| `npm run e2e` | Playwright E2E（`npm run build` の後に実行） |

## GitHub Pages への公開

1. GitHub にリポジトリを作って push します。
2. Settings → Pages → Build and deployment → Source を「**GitHub Actions**」にします。
3. `main` に push すると `.github/workflows/deploy.yml` が次の順に実行し、Pages に公開します。
   1. Excel → SQLite 変換
   2. ユニットテスト
   3. ビルド
   4. E2E

`base: './'` と HashRouter を使うので、リポジトリ名に関係なくサブパスで動きます。
SQLite の永続化には COOP/COEP ヘッダが不要な `opfs-sahpool` VFS を使うので、GitHub Pages でもそのまま動きます。

## データの出典

- `data/raw/*.xlsx`: 文部科学省「日本食品標準成分表（八訂）増補2023年」第2章データ（本表、アミノ酸成分表編4、脂肪酸成分表編3、炭水化物成分表編3）と正誤表（2026年3月27日更新版）
  https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html
- `data/curated/weight_change.csv`: 同書の表12「調理方法の概要および重量変化率表」から `scripts/extract_weight_change.py` で抽出したもの
- 1日の目標値: 厚生労働省「日本人の食事摂取基準（2025年版）」の成人の値をもとにした参考値です。設定画面で上書きできます。
