# Amadeus Training 開発メモ（エージェント向け）

- Amadeus の姉妹版。ビルドなし・外部ライブラリなし（数式の KaTeX を除く）。外へ通信しない（CSP を緩めない）。
- 記録の画面に分析・グラフを足さない（Training OS 企画書 第9節）。通常のセットは「セット完了」1回で終わるようにする。
- 未記入の値を補わない。予定と実績を混ぜない。種目の id と set・session の id は変えない（将来の挙上速度の記録と結びつける）。
- 書き込みは `app.js` の `inOrder()` を通す。入力途中の値は `tweak()` で変える。
- 部位係数の正本は Notion の Exercise Master。`js/seed.js` を変えたら `SEEDED` を新しくする。
- `css/style.css`・`js/merge.js` は Amadeus の複製。固有の分は `css/training.css` に書く。
- `confirm()` を使わず `ask()` を使う（Artifact で動かないため）。設定の画面名は `#config`（`#settings` は Artifact で予約済み）。
- データの形を変えたら `js/schema.js` の `SCHEMA` と `migrate()`、README を更新する。
- JSファイルを足したら `sw.js` の `FILES` に足し、`CACHE` の番号を上げる。ほかのアプリの写しを消さない。
- 実際の記録・バックアップ・CSV、個人や職場の情報をコミットしない。試験の値は架空にする。
- 変更したら `npm test` を通す。入力欄16px以上・ボタン44px以上・横はみ出しなしを保つ。
- 画面の明るさは `js/theme.js`（全アプリで同じファイル）が `<html data-tone>` に入れる。明るい表示の色は `css/style.css` の末尾の `:root[data-tone=light]` に集める。色を直に書かず、`var(--名前,暗い表示の色)` で書く。直すときは全アプリをそろえる。
- 時計・ニキシー管の数字・世界線は `js/nixie.js` と `css/nixie.css`（全アプリで同じファイル）。直すときは全アプリをそろえる。
- 文章の中の数式は `js/math.js`・`css/math.css`・`js/katex.min.js`（全アプリで同じファイル）。KaTeX は数式の表示だけに使う外部ライブラリの例外（2026-12-27 拓未の依頼）。保存は LaTeX のまま。MathML で出し、CSP を変えない。数式を書ける欄は `<html data-math>` に挙げる。直すときは全アプリをそろえる。
