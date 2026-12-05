// 戦果の画面の賞（省エネ賞・最速賞）の選び方。DOM に触らない関数にして、テストできるようにしている。
import { CONTRIB_FLOOR } from './stats.js';
/** 省エネ賞・最速賞の対象になる戦果の下限（%）。余力の上乗せと同じ線（CONTRIB_FLOOR）にそろえる */
export const AWARD_FLOOR_SCORE = CONTRIB_FLOOR * 100;
const scoreOf = (st) => st.score ?? st.accuracy;
/**
 * 値が最も小さい人を選ぶ（燃費・速さ）。戦果が下限に届かない人は選ばない。
 * 該当者がいなければ null。同じ値の人が並んだら、順位表で先に出てくる人（従来どおり）。
 */
export function pickLowestAmongQualified(standings, key) {
    const xs = standings.filter((st) => scoreOf(st) >= AWARD_FLOOR_SCORE).sort((a, b) => a[key] - b[key]);
    return xs[0] ?? null;
}
//# sourceMappingURL=awards.js.map