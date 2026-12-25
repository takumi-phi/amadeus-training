# Amadeus Training

筋力トレーニングの記録。Amadeus の姉妹版。Training OS 企画書の第9節（BIG3起点・視覚情報の最小化）を、端末内で動く範囲（段階A・B）で形にした。ビルドなし・外部ライブラリなし。

| 画面 | 内容 |
|---|---|
| 種目（起動時） | DL・SQ・BP の3つ → 種目 → セットの記録。進行中の回に戻る、終える |
| セットの記録 | 重量・回数・構成（1×1、2×2、3×3、10×5、Custom）、セット完了、RPE（任意）、休憩 |
| LOG | 回ごとの記録。1セットずつ直せる |
| REVIEW | 週のセット数、部位別 Effective Sets、種目ごとの推定1RMの推移 |
| EXPORT | JSONバックアップと復元、CSV 3種 |
| SETTINGS | 種目（構成・刻み・休憩・部位係数）、時間の目安、音 |

## 決まりごと
- 最初のセットを終えたときに回が始まる。日をまたいでも1回のまま、始めた生活日（既定は4時区切り）に入れる。
- 終え忘れても、最後のセットから4時間で、最後のセットの時刻に閉じる。
- 前回値は入力の初期値に使うだけで、実績にはしない。RPEを選ばなければ未記入（null）のまま残す。
- 予定（plan）と実績（kg・reps）を別に持つ。
- バーベルは実重量、ダンベルは片手、ディップスとチンニングは追加重量。追加 0kg は自重として重量を空にする。
- ウォームアップは、組の進み・集計・Training Records の列のCSVに入れない。
- Volume＝重量×回数。Effective Sets＝セット数×部位係数（いまの係数で数え直す）。
- 推定1RMは Brzycki 式 `重量×36/(37−x)`、x＝回数＋(10−RPE)。RPEなしは余力0。12回を超えるもの、追加重量、自重は推定しない。

## 確かめてほしい初期値
- ハイバー・ポーズのスクワットは Exercise Master に独立した行がないため、「スクワット」の係数を使っている。
- 企画書に指定のない種目の構成と、すべての休憩の目安（90〜240秒）は仮の値。SETTINGS で変えられる。

## できないこと
- Notion への自動転送はない。CSVを出して手で取り込む。種目マスターのリレーションはCSVでは付かない。
- 端末どうしの同期はしない。移すときは JSONバックアップを使う（設定と入力途中の値は入らない）。
- iPhone では、画面を消している間は休憩の音が出ない（時間は正しく進む）。

## JSON バックアップ（schema 1）
`{app: "amadeus-training", schema: 1, exported, data: {exercises, sessions, sets}, deleted: {ストア名: [{id, deleted}]}}`
- exercises `{id, created, updated, name, lifts[], master, variation, load, plan{reps,sets}, step, rest(秒), coef[11], order, hidden}`
- sessions `{id, created, updated, started, ended, note}`
- sets `{id, created, updated, sessionId, exId, block, at, name, master, variation, load, kind(warm|work|top|back), kg|null, reps, rpe|null, plan{reps,sets}, note}`

挙上速度（VBT）を足すときは、set の id とレップ番号で結びつける別のストアにする。復元は統合（新しい更新が勝つ・削除したものは復活させない）。

## 構成
`js/lift.js` 計算・集計・CSV（純粋関数）／`js/seed.js` 最初の種目／`js/app.js` 画面／`js/time.js` 日付／`js/signal.js` 音・点灯／`js/store.js`・`js/merge.js`・`js/backup.js` 保存（姉妹アプリと同じ規則）

```
npm install
npm test
```
