// 告知の画像（PNG）を canvas で描く部品。管理画面の「画像を作る」が使う。
// 見た目は scripts/build-banners.mjs の出力に合わせてある。
// ■ 結果発表の表彰台（podium）
//   上: 表彰台の絵（podium.ts の「最終結果発表」の最後の場面。768×432 を、縦横比を保ってドットをくっきり拡大）
//   下: 細い帯（ロゴ・題・小見出し）。スクリプトでは HTML で組んでいる文字を、ここでは canvas に描き直す
// スクリプトの CSS（.podium / .pbar / .logo-en / .title）を写してあるので、そちらを変えたらここも合わせること。
// ■ 予告・開催中・締切間近（teaser / open / deadline）: このファイルの後半。見本の討伐の 1 コマ（ボスは影）に、枠（.win）と日付の札（.paper）を重ねる
import { ArenaRenderer } from './arena.js';
import { scriptFor } from './api.js';
import { WAVE_SECONDS } from './arena-common.js';
import { createPodium, podiumCand, podiumPlan, PODIUM_MIN_FINAL } from './podium.js';
import { fontStack, isRtl, tl } from '../shared/i18n.js';
/** w×h: 画像の大きさ、u: 1 単位の長さ（スクリプトの --u）、bar: 下の帯の高さ */
export const BANNER_SIZES = {
    og: { w: 1200, h: 630, u: 1, bar: 76 },
    slide: { w: 1920, h: 1080, u: 1.6, bar: 120 },
};
export const ART_W = 768, ART_H = 432; // 表彰台の絵の大きさ（podium.ts の W, H）
// 色（public/style.css・scripts/build-banners.mjs の CSS と同じ）
const C = { win: '#0d1022', ink: '#ece9f6', accent: '#feae34', info: '#5fcde4', danger: '#e43b44', black: '#05060d', outline: '#2a0f08' };
// 書体は画面と同じ（DotGothic16 に無い字は、言語ごとの書体で補う。日本語ならスクリプトの CSS と同じ並び）
const FONT = () => fontStack();
const LOGO_FONT = () => `"Silkscreen", ${fontStack()}`;
export const LOGO_TEXT = 'AGENT GUILD';
/** 文字を行の真ん中（cy）に置くときの、ベースラインの位置。CSS の line-height に関係なく、上下の余白は等分される */
function baselineAt(g, cy) {
    const m = g.measureText('あAg');
    const a = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent, d = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
    return cy + (a - d) / 2;
}
// 文字の向き。canvas は DOM につないでいないので、言語に合わせて決めておく（アラビア語は右から左。textAlign の left / right は向きに関係なく画面の左右）
const setDirection = (g) => { g.direction = isRtl() ? 'rtl' : 'ltr'; };
const setFont = (g, font, spacingPx = 0) => { g.font = font; if ('letterSpacing' in g)
    g.letterSpacing = `${spacingPx}px`; };
/** ロゴ「AGENT GUILD」（上が白っぽい黄色から下が橙になるグラデーション・黒い縁と赤い影）。書体は先に setFont で決めておく。cy は文字の真ん中の高さ */
function drawLogo(g, lx, lb, cy, lf, u) {
    const grad = g.createLinearGradient(0, cy - lf / 2, 0, cy + lf / 2);
    [[0, '#fff6c8'], [0.38, '#ffd23f'], [0.62, '#ff9b2f'], [1, '#e8572a']].forEach(([o, col]) => grad.addColorStop(o, col));
    const edge = [-2 * u, 0, 2 * u]; // 縁は、上下左右 2 単位ぶん太らせた形（CSS の drop-shadow を 4 回重ねたもの）
    g.fillStyle = C.danger;
    for (const dx of edge)
        for (const dy of edge)
            g.fillText(LOGO_TEXT, lx + dx + 3 * u, lb + dy + 3 * u);
    g.fillStyle = C.outline;
    for (const dx of edge)
        for (const dy of edge)
            if (dx || dy)
                g.fillText(LOGO_TEXT, lx + dx, lb + dy);
    g.fillStyle = grad;
    g.fillText(LOGO_TEXT, lx, lb);
}
/** 表彰台の画像（絵＋下の帯）を描いた canvas を返す。art は表彰台の絵（768×432） */
export function drawPodiumBanner(art, size, text) {
    const { w, h, u, bar } = BANNER_SIZES[size];
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    setDirection(g);
    g.fillStyle = '#12152a';
    g.fillRect(0, 0, w, h);
    // 絵: 帯の上いっぱいに、縦横比を保って（contain）置く。ドットはぼかさない。
    // 置く位置は、スクリプトの出力と同じ（CSS の `.s-og .art` / `.s-slide .art` の object-position: 30% 60%。.podium の 50% 0 は、あとの行に上書きされている）
    const artH = h - bar, k = Math.min(w / ART_W, artH / ART_H), aw = ART_W * k, ah = ART_H * k;
    g.fillStyle = C.black;
    g.fillRect(0, 0, w, artH);
    g.imageSmoothingEnabled = false;
    // ブラウザが <img> を描くときと同じに、置く四角の端を画素に丸める
    const ax = (w - aw) * 0.3, ay = (artH - ah) * 0.6;
    const dx = Math.round(ax), dy = Math.round(ay);
    g.drawImage(art, dx, dy, Math.round(ax + aw) - dx, Math.round(ay + ah) - dy);
    // 帯: 背景と、上の縁
    const border = Math.max(1, Math.floor(3 * u)), top = h - bar;
    g.fillStyle = C.win;
    g.fillRect(0, top, w, bar);
    g.fillStyle = C.ink;
    g.fillRect(0, top, w, border);
    const cy = top + border + (bar - border) / 2; // 帯の中身の真ん中の高さ
    const padX = 36 * u, gap = 28 * u;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    // ロゴ（Silkscreen 700・上が白っぽい黄色から下が橙になるグラデーション・黒い縁と赤い影）
    const lf = 30 * u;
    setFont(g, `700 ${lf}px ${LOGO_FONT()}`, 0.02 * lf);
    const logoW = g.measureText(LOGO_TEXT).width, lb = baselineAt(g, cy), lx = padX;
    drawLogo(g, lx, lb, cy, lf, u);
    // 題（アクセント色・左に小さな四角）と小見出し（右寄せ・水色）。長いときは題の文字を縮めて収める
    const x0 = lx + logoW + gap, right = w - padX;
    const subSize = 24 * u;
    let subW = 0;
    if (text.sub) {
        setFont(g, `${subSize}px ${FONT()}`);
        subW = g.measureText(text.sub).width;
    }
    const titleX = x0 + 12 * u + 12 * u; // 題の文字の左端（左の四角のぶん右へ）
    if (text.title)
        subW = Math.min(subW, (right - x0) / 2); // 題と並ぶときは、小見出しは半分まで（はみ出す分は詰めて描く）
    else
        subW = Math.min(subW, right - x0);
    let tf = 30 * u, titleW = 0;
    const room = right - titleX - (subW ? subW + gap : 0); // 題に使える幅
    const widthAt = (px) => { setFont(g, `${px}px ${FONT()}`, 0.06 * px); return g.measureText(text.title).width; };
    if (text.title) {
        titleW = widthAt(tf);
        while (titleW > room && tf > 14 * u) {
            tf -= u;
            titleW = widthAt(tf);
        }
    }
    if (text.title) {
        const sq = 12 * u;
        g.fillStyle = C.danger;
        g.fillRect(x0 + 4 * u, cy - sq / 2 + 4 * u, sq, sq);
        g.fillStyle = C.accent;
        g.fillRect(x0, cy - sq / 2, sq, sq);
        setFont(g, `${tf}px ${FONT()}`, 0.06 * tf);
        g.fillStyle = C.accent;
        g.fillText(text.title, titleX, baselineAt(g, cy), Math.max(1, room)); // 縮めても入らないときは、横に詰める
    }
    if (text.sub) {
        setFont(g, `${subSize}px ${FONT()}`);
        g.textAlign = 'right';
        g.fillStyle = C.info;
        g.fillText(text.sub, right, baselineAt(g, cy), Math.max(1, subW));
        g.textAlign = 'left';
    }
    if ('letterSpacing' in g)
        g.letterSpacing = '0px';
    return c;
}
// ---- 書体 ----
/** 書体（DotGothic16・ロゴの Silkscreen）を読み込む。text は描く文字（日本語の書体は、使う字の分だけ読みこまれる）。読めなかったら false */
// 書体の CSS の読み込み（1回だけ）。読み終わる前に描き直すときも、同じ読み込みを待つ
let fontCss = null;
export async function loadBannerFonts(text) {
    // Silkscreen は、ふだんの画面では読んでいない。画像を作るときだけ読む
    fontCss ??= new Promise((done) => {
        const l = document.createElement('link');
        l.id = 'banner-fonts';
        l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=Silkscreen:wght@400;700&display=block';
        l.onload = () => done();
        l.onerror = () => done();
        document.head.append(l);
    });
    await fontCss;
    const sample = [...new Set(text + 'あ')].join('');
    await Promise.all([
        document.fonts.load('16px "DotGothic16"', sample).catch(() => []),
        document.fonts.load(`700 30px "Silkscreen"`, LOGO_TEXT).catch(() => []),
    ]);
    const has = (family) => [...document.fonts].some((f) => f.family.replace(/"/g, '') === family && f.status === 'loaded');
    return has('DotGothic16') && has('Silkscreen');
}
// ---- 表彰台の絵 ----
// 絵の元: 紹介ページと同じ同梱の見本の討伐（参加者の心得・持ち物などは入っていない）。1回だけ読む
let demo = null;
const demoBattle = () => (demo ??= fetch('demo/lp-battle.json').then((r) => { if (!r.ok)
    throw new Error(`demo ${r.status}`); return r.json(); }).catch((e) => { demo = null; throw e; }));
/** 保存した JSON（/api/battle の返事、または /api/admin/podium の返事）から、表彰台の順位に要るものと、そのシーズンの決まり（costRules）を取り出す。
 *  scripts/build-banners.mjs の --ranking が使う。決まりが JSON に入っていれば、呼ぶ側で applyCostRules に渡してから数える（管理画面は getSeason() でやっていること）。
 *  終わったシーズンの順位表（standings）が入っていれば、数え直さずにその順と戦果を使う（podiumCands） */
export function podiumRankingOf(j) {
    const o = (j ?? {});
    if (!Array.isArray(o.entrants))
        throw new Error('entrants がありません');
    const caseIds = Array.isArray(o.caseIds) ? o.caseIds : Array.isArray(o.cases) ? o.cases.map((c) => c.id) : null;
    if (!caseIds)
        throw new Error('cases（または caseIds）がありません');
    const rules = o.costRules ?? o.task?.costRules;
    return {
        rank: { caseIds, entrants: o.entrants, ...(Array.isArray(o.standings) ? { standings: o.standings } : {}) },
        costRules: rules && typeof rules === 'object' ? rules : null,
    };
}
/** 表彰台に立つ人（上位10人）。3人未満なら null。
 *  終わったシーズン（standings あり）は、終わったときの順位表の順と戦果にそろえる。いまのシーズンは、順位表と同じ決め方で数える */
export function podiumCands(r) {
    if (!r.standings)
        return podiumPlan(r.entrants, r.caseIds.map((id) => ({ id })), 'final');
    const byId = new Map(r.entrants.map((e) => [e.id, e]));
    const rows = r.standings.filter((x) => byId.has(x.id));
    if (rows.length < PODIUM_MIN_FINAL)
        return null;
    return rows.slice(0, 10).map((x) => podiumCand(byId.get(x.id), x.score));
}
/** 順位に載る人が足りない（3人未満）かどうか */
export const podiumShort = (r) => podiumCands(r) === null;
/** 表彰台の絵（768×432・「最終結果発表」の最後の場面）を描く。3人未満なら null。書体は先に loadBannerFonts で読んでおくこと */
export async function podiumArt(r) {
    const cands = podiumCands(r);
    if (!cands)
        return null;
    // 背景は、紹介ページと同じ同梱の討伐（ボスが消えたあとの舞台）。画面の飾り（ボスの名前など）は plain で出さない
    const script = scriptFor(await demoBattle());
    const probe = new ArenaRenderer(document.createElement('canvas'), script);
    const cv = document.createElement('canvas');
    cv.width = ART_W;
    cv.height = ART_H;
    const snap = document.createElement('canvas');
    snap.width = ART_W;
    snap.height = ART_H;
    const scene = createPodium(cv, script, probe.revealAt, cands, 'final', snap, true);
    scene.draw(scene.duration + 0.05);
    return cv;
}
/** 絵に描く文字（書体を読みこむ字の元）: 順位に載る人の名前・チーム名と、表彰台の固定の文言 */
export function podiumText(r) {
    const cands = podiumCands(r) ?? [];
    const ranks = cands.slice(5).map((_, i) => tl('{0}位', i + 6)).join(''); // 6位以下の足もとの順位
    return cands.map((x) => x.name + x.team).join('') + ranks + tl('最終結果発表') + tl('討伐完了！') + tl('入賞おめでとう！') + '0123456789.%';
}
/** 帯の文字の既定。docs/announce/banners/banners.json の結果発表（podium）の title「{season}」・sub「{resultsDate} 発表」に、シーズン名と発表日を差し込んだもの */
export function podiumDefaults(season, resultsDate) {
    return { title: season, sub: tl('{0} 発表', resultsDate) };
}
export const ANNOUNCE_KINDS = ['teaser', 'open', 'deadline'];
/** 大きさごとの並べ方（スクリプトの .s-og など）。u: 1 単位の長さ、win: 枠の置き場所（px）、paper: 札の置き場所、art: 絵を置く四角（幅・高さの割合）と object-position */
export const ANNOUNCE_SIZES = {
    og: { w: 1200, h: 630, u: 1, win: { left: 44, bottom: 48, width: 700 }, paper: { right: 56, bottom: 70 }, art: { x: 0, w: 1, h: 1, px: 0.3, py: 0.6 } },
    header: { w: 1500, h: 500, u: 1.1, win: { left: 44, top: 44, width: 610 }, paper: { left: 64, bottom: 46 }, art: { x: 0.43, w: 0.57, h: 1, px: 0, py: 0.6 } },
    square: { w: 1080, h: 1080, u: 1.25, win: { left: 56, right: 56, bottom: 150 }, paper: { left: 72, bottom: 52 }, art: { x: 0, w: 1, h: 0.62, px: 0.28, py: 0.6 } },
    slide: { w: 1920, h: 1080, u: 1.6, win: { left: 72, bottom: 80, width: 1130 }, paper: { right: 96, bottom: 120 }, art: { x: 0, w: 1, h: 1, px: 0.3, py: 0.6 } },
    // メール: 小さいので、ロゴ・大会の名前・ひとこと・札は出さず、小見出しを枠の中に 1 行で出す
    mail: { w: 600, h: 200, u: 0.62, win: { left: 14, top: 18, bottom: 14, width: 300 }, art: { x: 0.5, w: 0.5, h: 1, px: 0, py: 0.62 } },
};
/** 大会の名前の既定（banners.json の vars.event の見本） */
export const defaultEventName = () => tl('社内AI大会');
/** 文言の既定。docs/announce/banners/banners.json の patterns.<種類> に、vars を差し込んだもの（日本語のとき、文字まで同じ） */
export function announceDefaults(kind, v) {
    const base = { kicker: v.event, title: v.season };
    if (kind === 'teaser')
        return { ...base, tag: tl('開催予告'), big: tl('{0} 開幕', v.openDate), sub: tl('AIの冒険者を育てて、みんなでボスに挑む'), note: tl('ボスの正体は、開幕の日に。') };
    if (kind === 'open')
        return { ...base, tag: tl('開催中'), big: tl('開幕！ 冒険者募集中'), sub: tl('期間 {0}', v.period), note: tl('コードは書きません。ことばで育てて、送り出すだけ。') };
    return { ...base, tag: tl('締切間近'), big: tl('締切まで あと{0}日', v.daysLeft), sub: tl('{0} 締切', v.deadline), note: tl('順位に使われるのは、最新の提出です。') };
}
const PAPER_TILT = -2 * Math.PI / 180;
/** 画像の中の、文字と枠の置き場所を決める（スクリプトの HTML/CSS が組む位置を写したもの） */
export function announceLayout(size, t, measure) {
    const S = ANNOUNCE_SIZES[size], { w, h, u } = S, mail = size === 'mail';
    const border = Math.max(1, Math.floor(3 * u)), radius = 6 * u;
    const pad = mail ? { t: 16, r: 14, b: 10, l: 14 } : { t: 22 * u, r: 26 * u, b: 20 * u, l: 26 * u };
    const winX = S.win.left, winW = S.win.width ?? w - S.win.left - S.win.right;
    const cx = winX + border + pad.l, cw = winW - 2 * border - pad.l - pad.r;
    const rows = [];
    if (!mail)
        rows.push({ role: 'logo', text: LOGO_TEXT, size: 30 * u, spacing: 0.02 * 30 * u, lh: 1, mt: 0, mb: 8 * u, indent: 0, logo: true });
    if (!mail && t.kicker)
        rows.push({ role: 'kicker', text: t.kicker, size: 18 * u, spacing: 0.1 * 18 * u, lh: 1.4, mt: 0, mb: 0, indent: 0 });
    if (t.title) {
        const fs = mail ? 19 : 34 * u;
        rows.push({ role: 'title', text: t.title, size: fs, spacing: 0.06 * fs, lh: 1.3, mt: 0, mb: 0, indent: 24 * u });
    }
    if (t.big) {
        const fs = mail ? 26 : 50 * u;
        rows.push({ role: 'big', text: t.big, size: fs, spacing: 0.04 * fs, lh: 1.25, mt: 4 * u, mb: 0, indent: 0 });
    }
    if (mail && t.sub)
        rows.push({ role: 'sub', text: t.sub, size: 13, spacing: 0, lh: 1.3, mt: 4, mb: 0, indent: 0 });
    if (!mail && t.note)
        rows.push({ role: 'note', text: t.note, size: 16 * u, spacing: 0, lh: 1.5, mt: 10 * u, mb: 0, indent: 0 });
    const contentH = rows.reduce((a, r) => a + r.mt + r.size * r.lh + r.mb, 0);
    const winH = S.win.top !== undefined && S.win.bottom !== undefined ? h - S.win.top - S.win.bottom : 2 * border + pad.t + contentH + pad.b;
    const winY = S.win.top ?? h - S.win.bottom - winH;
    const lines = [];
    const line = (role, text, x, top, lh, size, spacing, maxW, logo = false) => {
        const natural = measure(text, size, spacing, logo);
        const l = { role, text, x, top, h: lh, size, spacing, natural, width: Math.max(0, Math.min(natural, maxW)) };
        lines.push(l);
        return l;
    };
    // 見出し（枠の上の縁に重ねる。top: -0.9em、左 14 単位、左右に 8 単位の余白）
    let tagBox = null;
    if (t.tag) {
        const fs = mail ? 13 : 20 * u, bx = winX + border + 14 * u, top = winY + border - 0.9 * fs;
        const l = line('tag', t.tag, bx + 8 * u, top, 1.6 * fs, fs, 0.12 * fs, winW - 2 * border - 28 * u - 16 * u);
        tagBox = { x: bx, y: top, w: l.width + 16 * u, h: 1.6 * fs };
    }
    let y = winY + border + pad.t;
    for (const r of rows) {
        y += r.mt;
        const lh = r.size * r.lh;
        const l = line(r.role, r.text, cx + r.indent, y, lh, r.size, r.spacing, cw - r.indent, r.logo);
        const ja = tl('エージェントギルド');
        if (r.role === 'logo' && ja.toUpperCase() !== LOGO_TEXT) { // ロゴの右に、小さくその言語での名前（同じベースライン。ロゴと同じ綴りの言語では出さない）
            const fs = 14 * u, x = l.x + l.width + 12 * u;
            line('logoJa', ja, x, y, lh, fs, 0.4 * fs, cx + cw - x);
        }
        y += lh + r.mb;
    }
    // 札（日付など）。傾けた外まわりが、枠の中の文字に重なるときは、まず札を（本来の半分まで）詰め、それでも重なる行は、その行を詰める
    let paper = null;
    if (S.paper && t.sub && !mail) {
        const P = S.paper, fs = 22 * u, spacing = 0.06 * fs, bh = 20 * u + 1.3 * fs, chrome = 36 * u + 20 * u; // 左右の余白と、左の印
        const natural = measure(t.sub, fs, spacing);
        const margin = P.left ?? P.right;
        const place = (bw) => {
            const x = P.right !== undefined ? w - P.right - bw : P.left, y0 = h - P.bottom - bh;
            const c = Math.cos(PAPER_TILT), s = Math.abs(Math.sin(PAPER_TILT)), e = 4 * u; // 縁の太さ
            const hx = (bw / 2 + e) * c + (bh / 2 + e) * s, hy = (bw / 2 + e) * s + (bh / 2 + e) * c;
            const mx = x + bw / 2, my = y0 + bh / 2;
            return { box: { x, y: y0, w: bw, h: bh }, bounds: { x: mx - hx, y: my - hy, w: 2 * hx + 8 * u, h: 2 * hy + 8 * u } }; // 右下に影
        };
        const gap = 24 * u;
        const crosses = (l, b) => l.top < b.y + b.h && l.top + l.h > b.y;
        let bw = Math.min(natural + chrome, w - 2 * margin);
        let pl = place(bw);
        if (P.right !== undefined) {
            const textRight = Math.max(0, ...lines.filter((l) => crosses(l, pl.bounds)).map((l) => l.x + l.width));
            const room = w - P.right - (textRight + gap);
            if (room < bw) {
                bw = Math.max(Math.min(bw, (natural + chrome) / 2), room);
                pl = place(bw);
            }
            // 札がどれだけ長くても、枠の文字の左半分より左には来させない（枠の行が幅 0 で消えないように）
            const floorX = cx + cw / 2 + gap;
            while (pl.bounds.x < floorX && bw > chrome + u) {
                bw = Math.max(chrome + u, bw - u);
                pl = place(bw);
            }
        }
        for (const l of lines) {
            if (!crosses(l, pl.bounds) || l.x >= pl.bounds.x + pl.bounds.w)
                continue;
            if (l.x + l.width > pl.bounds.x - gap)
                l.width = Math.max(0, pl.bounds.x - gap - l.x);
        }
        const tl_ = { role: 'paper', text: t.sub, x: pl.box.x + chrome - 18 * u, top: pl.box.y + 10 * u, h: 1.3 * fs, size: fs, spacing, natural, width: Math.max(0, Math.min(natural, bw - chrome)) };
        paper = { ...pl, line: tl_ };
    }
    return { w, h, u, win: { x: winX, y: winY, w: winW, h: winH }, border, radius, tagBox, lines, paper };
}
const ANNOUNCE_COLORS = { read: '#d2d5e8', paper: '#efe2c0', paperInk: '#2b1d12', paperEdge: '#5a3a1e', seal: '#9a2a22', logoJa: '#fff1d6', deadline: '#ff6b74' };
/** 絵の色合い（スクリプトの .teaser .art などの filter） */
const ART_FILTER = { teaser: 'brightness(.62) saturate(.7)', open: 'none', deadline: 'saturate(1.1) contrast(1.05)' };
/** 暗くする幕（スクリプトの .shade）。大きさごと（横長・正方形・メール）か、og / slide はパターンごと */
function paintShade(g, kind, size, w, h) {
    const linear = (x0, y0, x1, y1, stops) => {
        const gr = g.createLinearGradient(x0, y0, x1, y1);
        stops.forEach(([o, c]) => gr.addColorStop(o, c));
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
    };
    // radial-gradient(ellipse at X Y, …): 楕円の大きさは farthest-corner（いちばん遠い角を通る）
    const radial = (fx, fy, stops) => {
        const cx = w * fx, cy = h * fy, rx = Math.max(cx, w - cx) * Math.SQRT2, ry = Math.max(cy, h - cy) * Math.SQRT2;
        g.save();
        g.translate(cx, cy);
        g.scale(1, ry / rx);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        stops.forEach(([o, c]) => gr.addColorStop(o, c));
        g.fillStyle = gr;
        g.fillRect(-cx, -cy * rx / ry, w, h * rx / ry);
        g.restore();
    };
    if (size === 'header')
        return linear(0, 0, w, 0, [[0, '#0d1022'], [0.43, '#0d1022'], [0.5, 'rgba(13,16,34,0)']]);
    if (size === 'square')
        return linear(0, 0, 0, h, [[0.46, 'rgba(13,16,34,0)'], [0.62, '#0d1022']]);
    if (size === 'mail')
        return linear(0, 0, w, 0, [[0, '#0d1022'], [0.5, '#0d1022'], [0.55, 'rgba(13,16,34,0)']]);
    if (kind === 'teaser')
        return radial(0.25, 0.4, [[0, 'rgba(13,16,34,0)'], [0.4, 'rgba(13,16,34,.25)'], [1, 'rgba(5,6,13,.85)']]);
    if (kind === 'open')
        return linear(0, 0, 0, h, [[0.4, 'rgba(13,16,34,0)'], [1, 'rgba(13,16,34,.6)']]);
    return radial(0.5, 0.4, [[0.35, 'rgba(228,59,68,0)'], [1, 'rgba(120,10,20,.55)']]);
}
function roundBox(g, x, y, w, h, r) {
    g.beginPath();
    if (typeof g.roundRect === 'function')
        g.roundRect(x, y, w, h, Math.max(0, r));
    else
        g.rect(x, y, w, h);
    g.fill();
}
/** 測る関数（canvas の measureText） */
function canvasMeasure(g) {
    return (text, size, spacing, logo) => { setFont(g, `${logo ? '700 ' : ''}${size}px ${logo ? LOGO_FONT() : FONT()}`, spacing); return g.measureText(text).width; };
}
/** 1 行を描く（幅が足りないときは横に詰める）。runs は色の違う区切り（締切の「3」だけ赤くするため）。
 *  行はいつも1回の fillText で描き（右から左の言語でも、語順と数字の置き場所が崩れないように）、色の違う区切りは、その区切りの幅だけ切り抜いて塗り重ねる。
 *  区切りは、左から右の言語では左から、右から左の言語では右から並ぶ */
function drawLine(g, l, runs, shadow) {
    if (!l.text || l.width <= 0)
        return;
    setFont(g, `${l.size}px ${FONT()}`, l.spacing);
    const b = baselineAt(g, l.top + l.h / 2), sx = l.natural > 0 ? Math.min(1, l.width / l.natural) : 1;
    const text = runs.map((r) => r.text).join(''), total = g.measureText(text).width, rtl = g.direction === 'rtl';
    g.save();
    g.translate(l.x, b);
    g.scale(sx, 1);
    g.textAlign = 'left';
    if (shadow) {
        g.fillStyle = shadow.color;
        g.fillText(text, shadow.d / sx, shadow.d);
    } // 影のずれは、詰めても同じ長さ
    g.fillStyle = runs[0].color;
    g.fillText(text, 0, 0);
    let from = 0;
    for (const r of runs) {
        const rw = g.measureText(r.text).width, x0 = rtl ? total - from - rw : from;
        from += rw;
        if (r.color === runs[0].color)
            continue;
        g.save();
        g.beginPath();
        g.rect(x0, -l.size * 2, rw, l.size * 4);
        g.clip();
        g.fillStyle = r.color;
        g.fillText(text, 0, 0);
        g.restore();
    }
    g.restore();
}
/** 予告・開催中・締切間近の画像を描いた canvas を返す。art は announceArt の絵。書体は先に loadBannerFonts で読んでおくこと */
export function drawAnnounceBanner(art, kind, size, text) {
    const S = ANNOUNCE_SIZES[size], { w, h } = S;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    setDirection(g);
    g.fillStyle = '#12152a';
    g.fillRect(0, 0, w, h);
    // 絵: 置く四角いっぱいに、縦横比を保って（cover）。ドットはぼかさない
    const bx = w * S.art.x, bw = w * S.art.w, bh = h * S.art.h;
    const k = Math.max(bw / art.width, bh / art.height), aw = art.width * k, ah = art.height * k;
    const ax = bx + (bw - aw) * S.art.px, ay = (bh - ah) * S.art.py;
    g.save();
    g.beginPath();
    g.rect(bx, 0, bw, bh);
    g.clip();
    g.imageSmoothingEnabled = false;
    const filter = ART_FILTER[kind], canFilter = typeof g.filter === 'string';
    if (canFilter)
        g.filter = filter;
    const dx = Math.round(ax), dy = Math.round(ay);
    g.drawImage(art, dx, dy, Math.round(ax + aw) - dx, Math.round(ay + ah) - dy);
    if (canFilter)
        g.filter = 'none';
    else if (kind === 'teaser') {
        g.fillStyle = 'rgba(0,0,0,.38)';
        g.fillRect(bx, 0, bw, bh);
    } // filter の無いブラウザは、暗くするだけ
    g.restore();
    paintShade(g, kind, size, w, h);
    const L = announceLayout(size, text, canvasMeasure(g)), u = L.u;
    const { x: wx, y: wy, w: ww, h: wh } = L.win;
    // 枠: 右下の黒い影（3 単位ふくらませて 6 単位ずらす）・まわりの縁取り・白い線・中
    g.fillStyle = C.black;
    roundBox(g, wx + 3 * u, wy + 3 * u, ww + 6 * u, wh + 6 * u, L.radius + 3 * u);
    g.fillStyle = C.win;
    roundBox(g, wx - 3 * u, wy - 3 * u, ww + 6 * u, wh + 6 * u, L.radius + 3 * u);
    g.fillStyle = C.ink;
    roundBox(g, wx, wy, ww, wh, L.radius);
    g.fillStyle = C.win;
    roundBox(g, wx + L.border, wy + L.border, ww - 2 * L.border, wh - 2 * L.border, L.radius - L.border);
    if (L.tagBox) {
        g.fillStyle = C.win;
        g.fillRect(L.tagBox.x, L.tagBox.y, L.tagBox.w, L.tagBox.h);
    }
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    const bigColor = kind === 'deadline' ? '#fff' : C.ink;
    for (const l of L.lines) {
        if (l.role === 'logo') {
            setFont(g, `700 ${l.size}px ${LOGO_FONT()}`, l.spacing);
            const cy = l.top + l.h / 2, lb = baselineAt(g, cy);
            const sx = l.natural > 0 ? Math.min(1, l.width / l.natural) : 1;
            g.save();
            g.translate(l.x, 0);
            g.scale(sx, 1);
            drawLogo(g, 0, lb, cy, l.size, u);
            g.restore();
            // 日本語の名前は、ロゴと同じベースライン
            const ja = L.lines.find((x) => x.role === 'logoJa');
            if (ja && ja.width > 0) {
                setFont(g, `${ja.size}px ${FONT()}`, ja.spacing);
                g.save();
                g.translate(ja.x, lb);
                g.scale(ja.natural > 0 ? Math.min(1, ja.width / ja.natural) : 1, 1);
                g.fillStyle = ANNOUNCE_COLORS.logoJa;
                g.fillText(ja.text, 0, 0);
                g.restore();
            }
            continue;
        }
        if (l.role === 'logoJa')
            continue;
        if (l.role === 'tag')
            drawLine(g, l, [{ text: l.text, color: kind === 'deadline' ? ANNOUNCE_COLORS.deadline : C.accent }]);
        else if (l.role === 'kicker' || l.role === 'sub')
            drawLine(g, l, [{ text: l.text, color: C.info }]);
        else if (l.role === 'note')
            drawLine(g, l, [{ text: l.text, color: ANNOUNCE_COLORS.read }]);
        else if (l.role === 'title') {
            // 左の小さな四角（赤い影つき）。行の真ん中にそろえる
            const sq = 12 * u, x = l.x - 24 * u, cy = l.top + l.h / 2;
            g.fillStyle = C.danger;
            g.fillRect(x + 4 * u, cy - sq / 2 + 4 * u, sq, sq);
            g.fillStyle = C.accent;
            g.fillRect(x, cy - sq / 2, sq, sq);
            drawLine(g, l, [{ text: l.text, color: C.accent }]);
        }
        else if (l.role === 'big') {
            // 締切間近は、はじめの数字（あと3日の「3」）だけ赤く
            const m = kind === 'deadline' ? /\d+/.exec(l.text) : null;
            const runs = m ? [{ text: l.text.slice(0, m.index), color: bigColor }, { text: m[0], color: ANNOUNCE_COLORS.deadline }, { text: l.text.slice(m.index + m[0].length), color: bigColor }].filter((r) => r.text)
                : [{ text: l.text, color: bigColor }];
            drawLine(g, l, runs, { d: 3 * u, color: C.black });
        }
    }
    // 札: 羊皮紙の色・ドットの縁（上下左右に 4 単位ずらした四角）・右下の影。-2 度傾ける
    if (L.paper) {
        const { box: b, line: l } = L.paper;
        g.save();
        g.translate(b.x + b.w / 2, b.y + b.h / 2);
        g.rotate(PAPER_TILT);
        g.translate(-b.w / 2, -b.h / 2);
        g.fillStyle = C.black;
        g.fillRect(8 * u, 8 * u, b.w, b.h);
        g.fillStyle = ANNOUNCE_COLORS.paperEdge;
        for (const [ex, ey] of [[4, 0], [-4, 0], [0, 4], [0, -4]])
            g.fillRect(ex * u, ey * u, b.w, b.h);
        g.fillStyle = ANNOUNCE_COLORS.paper;
        g.fillRect(0, 0, b.w, b.h);
        setFont(g, `${l.size}px ${FONT()}`, l.spacing);
        const base = baselineAt(g, 10 * u + l.h / 2);
        g.fillStyle = ANNOUNCE_COLORS.seal;
        g.fillRect(18 * u, base - 2 * u - 10 * u, 10 * u, 10 * u);
        drawLine(g, { ...l, x: l.x - b.x, top: l.top - b.y }, [{ text: l.text, color: ANNOUNCE_COLORS.paperInk }]);
        g.restore();
    }
    if ('letterSpacing' in g)
        g.letterSpacing = '0px';
    return c;
}
/** 絵に使う 1 コマ（scripts/build-banners.mjs の PATTERNS と同じ時刻と寄る所） */
export const ANNOUNCE_FRAME = {
    teaser: { time: 'intro:-0.2', mark: true, cam: { x: 215, y: 135, z: 1.2 } },
    open: { time: 'intro:0.1', cam: { x: 240, y: 145, z: 1.3 } },
    deadline: { time: 'intro:0.45', cam: { x: 230, y: 140, z: 1.25 } },
};
/** 予告・開催中・締切間近の絵（見本の討伐の登場の場面の 1 コマ）。画面の文字（ボスの名前など）は描かず、ボスは黒い影にする */
export async function announceArt(kind) {
    const data = await demoBattle();
    const F = ANNOUNCE_FRAME[kind];
    const c = document.createElement('canvas');
    let mark = null;
    // 描くあいだだけ、文字を描かないようにする（ほかの画面は、この間に描かれない: 同期で描き切る）
    const P = CanvasRenderingContext2D.prototype, realFill = P.fillText, realStroke = P.strokeText;
    P.fillText = function () { };
    P.strokeText = function () { };
    try {
        const r = new ArenaRenderer(c, scriptFor(data));
        const n = Number(F.time.slice(6)); // 'intro:<秒>': 討伐隊が出そろって武器を構える「タメ」の始まりから <秒> 後
        const time = (r.introPlan().hold + n) / WAVE_SECONDS - r.introLen;
        r.introHud = () => { };
        r.muted = true;
        r.camOverride = { mode: 'shot', ...F.cam };
        r.bossBar = () => { };
        r.gagOf = () => null; // 道具の名前を叫ぶ小芝居
        const quiet = r;
        for (const k of ['progressBar', 'comboHud', 'chainDmg', 'mineBand', 'reserveStrip', 'youMarker'])
            quiet[k] = () => { };
        // ボスを、別の画面に描いてから黒く塗りつぶして重ねる（姿の形だけ見せる）
        const rb = r;
        const draw = rb.drawBoss;
        rb.drawBoss = function (ctx, ...rest) {
            const t = document.createElement('canvas');
            t.width = ctx.canvas.width;
            t.height = ctx.canvas.height;
            const tc = t.getContext('2d', { willReadFrequently: true });
            tc.imageSmoothingEnabled = false;
            tc.setTransform(ctx.getTransform());
            draw.call(this, tc, ...rest);
            tc.setTransform(1, 0, 0, 1, 0, 0);
            tc.globalCompositeOperation = 'source-in';
            tc.fillStyle = '#07060f';
            tc.fillRect(0, 0, t.width, t.height);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = 1;
            ctx.drawImage(t, 0, 0);
            ctx.restore();
            const px = tc.getImageData(0, 0, t.width, t.height).data;
            let x0 = t.width, x1 = 0, y0 = t.height;
            for (let y = 0; y < t.height; y++)
                for (let x = 0; x < t.width; x++)
                    if (px[(y * t.width + x) * 4 + 3] > 0) {
                        if (x < x0)
                            x0 = x;
                        if (x > x1)
                            x1 = x;
                        if (y < y0)
                            y0 = y;
                    }
            if (x1 > x0)
                mark = { x: (x0 + x1) / 2, y: y0 };
        };
        r.frame = 0;
        r.draw(time);
    }
    finally {
        P.fillText = realFill;
        P.strokeText = realStroke;
    }
    const m = mark;
    if (m && F.mark) {
        // 影の上に、ドットの「？」を置く（書体に頼らずに描く）
        const Q = ['01110', '10001', '00001', '00010', '00100', '00000', '00100'];
        const g = c.getContext('2d'), k = 7, ox = Math.round(m.x - 2.5 * k), oy = Math.max(4, Math.round(m.y - 7 * k - 14));
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        for (const [col, d] of [['#05060d', 3], ['#ff6b74', 0]]) {
            g.fillStyle = col;
            Q.forEach((row, y) => [...row].forEach((b, x) => { if (b === '1')
                g.fillRect(ox + x * k + d, oy + y * k + d, k, k); }));
        }
        g.restore();
    }
    return c;
}
/** 書体を読みこむ字の元（画像に描く文字すべて） */
export const announceGlyphs = (t) => Object.values(t).join('') + tl('エージェントギルド') + '0123456789';
//# sourceMappingURL=banner.js.map