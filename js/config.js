// 演出・表示の調整値。演出は Amadeus と同じ値
export const VERSION = 'v0.4.2';
export const SPLASH = {
  enabled: true,           // A-UI-01 起動タイトル演出（タップ・キーでスキップ可）
  ms: 1900,
  oncePerLaunch: true,     // アプリを開くたびに1回。開いている間の再読込では出さない（sessionStorage）
};
export const BRANCH = {fadeMs: 320, scale: 1.08, enterMs: 400};   // A-UI-02 Branch Resolve
export const LOG_COUNT = 20;          // LOG に一度に並べる回数
export const TREND_COUNT = 24;        // 推移に出すトレーニングの回数
export const LOCK_MS = 1000;          // セット完了の二重タップを防ぐ時間
export const STALE_MS = 4 * 3600e3;   // 最後のセットからこの時間が過ぎたら、終え忘れとみなして最後のセットの時刻で閉じる
export const LIFTS = [['SQ', 'スクワット'], ['BP', 'ベンチプレス'], ['DL', 'デッドリフト']];   // 並びは SBD（大会の順）
export const PRESETS = [[1, 1], [2, 2], [3, 3], [10, 5]];         // 回数×セット数
export const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
export const KINDS = [['warm', 'ウォームアップ'], ['work', 'ワーク'], ['top', 'Top set'], ['back', 'バックオフ']];
// 設定の既定値（SETTINGS で変えられる）
export const DEFAULTS = {limit: 60, dayStart: 4, sound: true, awake: true, act: '筋トレ'};   // act は Life Log の活動名とそろえる
export const LIMITS = {limit: [10, 240], dayStart: [0, 6]};
