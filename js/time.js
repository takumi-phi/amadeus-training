// 日付（純粋関数）。日付の計算は日本時間（UTC+9、夏時間なし）で行う。Life Log の life.js と同じ規則
export const JST = 9 * 3600e3;
const H = 3600e3;
export const jstDate = ms => new Date(ms + JST).toISOString().slice(0, 10);
export const jstTime = ms => new Date(ms + JST).toISOString().slice(11, 16);
export const jstDateTime = ms => { const s = new Date(ms + JST).toISOString(); return s.slice(0, 10) + ' ' + s.slice(11, 19); };
export const jstMidnight = day => Date.parse(day + 'T00:00:00Z') - JST;
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const weekday = day => '日月火水木金土'[new Date(day + 'T00:00:00Z').getUTCDay()];
export const mondayOf = day => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); // 週は月曜始まり
export const md = day => +day.slice(5, 7) + '/' + +day.slice(8, 10);
export const dayLabel = day => md(day) + '（' + weekday(day) + '）';
// 生活日：区切り時刻 h（時）より前は前日に入れる
export const lifeDay = (v, h = 4) => jstDate((typeof v === 'number' ? v : Date.parse(v)) - h * H);
export const fmtDur = sec => { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? h + '時間' + (m ? m + '分' : '') : m + '分'; };
export const fmtClock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
