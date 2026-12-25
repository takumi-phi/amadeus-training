// 最初から入っている種目。master と coef は Notion の Exercise Master に合わせる（coef の並びは schema.js の PARTS の順）。
// 値を変えるときは SEEDED を新しい日時にする（利用者が直した種目は、直した日時が新しいので上書きされない）
const SEEDED = '2026-01-01T00:00:00.000Z';
const BAR = 'バーベル', DB = 'ダンベル片手', ADD = '追加重量', MC = 'マシン';
//   胸 三頭 前肩 広背 上背 後肩 二頭 四頭 ハム 臀部 起立筋
const C = {
  bench: [1, .5, .35, .1, .15, .05, 0, 0, 0, 0, 0],
  larsen: [1, .5, .3, .1, .15, .05, 0, 0, 0, 0, 0],
  dips: [.8, .8, .3, 0, .1, 0, 0, 0, 0, 0, 0],
  incPress: [.9, .4, .6, 0, .1, 0, 0, 0, 0, 0, 0],
  incFly: [1, 0, .2, 0, .05, 0, 0, 0, 0, 0, 0],
  cross: [1, 0, .15, 0, 0, 0, 0, 0, 0, 0, 0],
  squat: [0, 0, 0, 0, .1, 0, 0, 1, .3, .6, .4],
  bulgarian: [0, 0, 0, 0, .05, 0, 0, 1, .3, .8, .2],
  sumo: [0, 0, 0, .15, .3, .05, 0, .5, .5, .9, .7],
  conv: [0, 0, 0, .2, .4, .1, 0, .25, .7, .8, 1],
  pSumo: [0, 0, 0, .15, .35, .05, 0, .5, .55, .95, .75],
  pConv: [0, 0, 0, .2, .4, .1, 0, .25, .75, .85, 1],
  dbRdl: [0, 0, 0, .05, .15, 0, 0, .1, 1, .8, .5],
  chin: [0, 0, 0, 1, .5, .25, .7, 0, 0, 0, 0],
};
// id, 表示名, 分類, Exercise Master の種目名, バリエーション, 負荷種別, [回数, セット], 刻みkg, 休憩秒, 係数
const LIST = [
  ['dl-sumo', 'スモウ', ['DL'], 'Sumo Deadlift', '', BAR, [2, 2], 2.5, 240, C.sumo],
  ['dl-conv', 'コンベンショナル', ['DL'], 'Conventional Deadlift', '', BAR, [3, 3], 2.5, 240, C.conv],
  ['dl-psumo', 'ポーズ・スモウ', ['DL'], 'Paused Sumo Deadlift', '', BAR, [3, 3], 2.5, 240, C.pSumo],
  ['dl-pconv', 'ポーズ・コンベンショナル', ['DL'], 'Paused Conventional Deadlift', '', BAR, [3, 3], 2.5, 240, C.pConv],
  ['dl-dbrdl', 'ダンベルRDL', ['DL'], 'Dumbbell RDL', '', DB, [10, 5], 2, 120, C.dbRdl],
  ['dl-chin', 'チンニング', ['DL'], 'チンニング', '', ADD, [10, 5], 2.5, 120, C.chin],
  ['sq-high', 'ハイバー', ['SQ'], 'スクワット', 'ハイバー', BAR, [3, 3], 2.5, 240, C.squat],
  ['sq-pause', 'ポーズ', ['SQ'], 'スクワット', 'ポーズ', BAR, [3, 3], 2.5, 240, C.squat],
  ['sq-std', 'スクワット（標準）', ['SQ'], 'スクワット', '', BAR, [3, 3], 2.5, 240, C.squat],
  ['sq-bulgarian', 'ブルガリアンスクワット', ['SQ'], 'ブルガリアンスクワット', '', DB, [10, 5], 2, 120, C.bulgarian],
  ['bp-comp', 'コンペティション', ['BP'], 'ベンチプレス', '', BAR, [3, 3], 2.5, 180, C.bench],
  ['bp-larsen', 'ラーセン', ['BP'], 'Larsen Bench Press', '', BAR, [3, 3], 2.5, 180, C.larsen],
  ['bp-dips', 'ディップス', ['BP'], 'ディップス', '', ADD, [10, 5], 2.5, 120, C.dips],
  ['bp-incpress', 'インクラインDBプレス', ['BP'], 'Incline Dumbbell Press', '', DB, [10, 5], 2, 120, C.incPress],
  ['bp-incfly', 'インクラインDBフライ', ['BP'], 'Incline Dumbbell Fly', '', DB, [10, 5], 2, 120, C.incFly],
  ['bp-cross', 'ケーブルクロスオーバー', ['BP'], 'ケーブルクロスオーバー', '', MC, [10, 5], 2.5, 90, C.cross],
];
export const SEEDS = LIST.map(([id, name, lifts, master, variation, load, [reps, sets], step, rest, coef], i) =>
  ({id, created: SEEDED, updated: SEEDED, name, lifts, master, variation, load, plan: {reps, sets}, step, rest, coef, order: i, hidden: false}));
