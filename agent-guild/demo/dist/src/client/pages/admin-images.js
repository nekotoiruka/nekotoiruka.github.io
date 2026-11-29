// 管理画面（開催タブ）の「画像を作る」の欄。告知・結果発表の画像（PNG）を、見本を見ながら作って保存する。
// 種類: 予告・開催中・締切間近（見本の討伐の絵にシーズン名と日付を入れる）と、結果発表（表彰台。順位は、選んだシーズンの最終の順位。管理者だけが取れる /api/admin/podium）。
// 絵と文字の描き方は ../banner.ts（scripts/build-banners.mjs と同じ見た目）。
import { getSeason } from '../api.js';
import { h, toast } from '../ui.js';
import { localeOf, tl } from '../../shared/i18n.js';
import { ANNOUNCE_KINDS, ANNOUNCE_SIZES, BANNER_SIZES, announceArt, announceDefaults, announceGlyphs, defaultEventName, drawAnnounceBanner, drawPodiumBanner, loadBannerFonts, podiumArt, podiumDefaults, podiumShort, podiumText, } from '../banner.js';
const SIZE_LABEL = {
    og: () => tl('OGP・リンクのカード（1200×630）'),
    header: () => tl('横長のヘッダー（1500×500）'),
    square: () => tl('正方形（1080×1080）'),
    slide: () => tl('スライド・画面いっぱい（1920×1080）'),
    mail: () => tl('メール・チャットの見出し（600×200）'),
};
const KIND_LABEL = {
    teaser: () => tl('予告（開幕前）'),
    open: () => tl('開幕（開催中）'),
    deadline: () => tl('締切間近'),
    podium: () => tl('結果発表（表彰台）'),
};
const KINDS = [...ANNOUNCE_KINDS, 'podium'];
const sizesOf = (k) => (k === 'podium' ? Object.keys(BANNER_SIZES) : Object.keys(ANNOUNCE_SIZES));
const field = (label, el, note = '') => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), el, note ? h('span', { class: 'field-note' }, note) : null);
/** 保存するときのファイル名: <種類>-<大きさ>.png（scripts/build-banners.mjs の出力と同じ） */
export const bannerFileName = (kind, size) => `${kind}-${size}.png`;
// 日付の書き方（banners.json の見本は「12/1（火）」「12/18（金）18:00」。言語ごとの書き方にする）
const day = (iso) => new Date(iso).toLocaleDateString(localeOf(), { month: 'numeric', day: 'numeric', weekday: 'short' });
const dayTime = (iso) => `${day(iso)} ${new Date(iso).toLocaleTimeString(localeOf(), { hour: '2-digit', minute: '2-digit' })}`;
const valid = (iso) => !!iso && !Number.isNaN(Date.parse(iso));
/** シーズンの名前と日付から、文言に差し込む値を作る。締切までの日数は、いまから終了日時までを切り上げた日数。
 *  終了日時のないシーズンは、締切の日付と日数を「?」にする（書き足すところが見て分かるように） */
export function seasonVars(s, event, now = Date.now()) {
    const start = valid(s.start) ? day(s.start) : '', end = valid(s.end) ? dayTime(s.end) : '';
    return {
        event, season: s.label, openDate: start,
        period: start && end ? tl('{0} 〜 {1}', start, end) : start ? tl('{0} 〜', start) : '',
        deadline: end || '?',
        daysLeft: valid(s.end) ? String(Math.max(0, Math.ceil((Date.parse(s.end) - now) / 86_400_000))) : '?',
    };
}
const KEYS = ['tag', 'kicker', 'title', 'big', 'sub', 'note'];
export function imageCard(si) {
    const choices = [
        ...(si.scheduled ?? []).map((x) => ({ key: `scheduled:${x.start}`, label: x.label, title: x.title, kind: 'scheduled', start: x.start, end: x.end })),
        { key: 'current', label: si.current.label, title: si.current.title, kind: 'current', start: si.current.start, end: si.current.end },
        ...si.history.map((x) => ({ key: x.key, label: x.label, title: x.title, kind: 'past' })),
    ];
    const seasonText = (x) => x.kind === 'current' ? tl('{0}「{1}」（いまのシーズン）', x.label, x.title)
        : x.kind === 'past' ? tl('{0}「{1}」（終わったシーズン）', x.label, x.title) : tl('{0}「{1}」（予約したシーズン）', x.label, x.title);
    const kind = h('select', { 'aria-label': tl('種類') }, ...KINDS.map((k) => h('option', { value: k }, KIND_LABEL[k]())));
    const size = h('select', { 'aria-label': tl('大きさ') });
    const season = h('select', { 'aria-label': tl('シーズン') });
    const input = (max) => h('input', { maxlength: max });
    const inputs = { tag: input(20), kicker: input(40), title: input(60), big: input(40), sub: input(60), note: input(80) };
    const labels = { tag: () => tl('枠の見出し'), kicker: () => tl('大会の名前'), title: () => tl('題'), big: () => tl('大きな文字'), sub: () => tl('小見出し'), note: () => tl('ひとこと') };
    const fields = Object.fromEntries(KEYS.map((k) => [k, field(labels[k](), inputs[k], tl('空にすると出しません'))]));
    const reset = h('button', { class: 'btn btn-small', type: 'button' }, tl('文言を既定に戻す'));
    const save = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, tl('PNG で保存'));
    const status = h('p', { class: 'small muted', role: 'status', 'aria-live': 'polite' });
    const warn = h('p', { class: 'small', role: 'alert' });
    const stage = h('div', { class: 'banner-preview' });
    const aboutPodium = h('p', { class: 'small muted' }, tl('結果発表の画像を、ここで作って PNG で保存できます。順位は、選んだシーズンの最終の順位（ランキングと同じ、参加者ごとの最後に採点が終わった提出。見本は除く）です。伏せている名前は、伏せたまま出ます。'));
    const aboutAnnounce = h('p', { class: 'small muted' }, tl('予告・開催中・締切間近の画像は、紹介ページと同じ見本の討伐の絵に、シーズン名と日付を入れて作ります。ボスの姿は影にして伏せ、参加者の名前や持ち物は出しません。'));
    const k = () => kind.value;
    const chosen = () => choices.find((x) => x.key === season.value) ?? choices.find((x) => x.kind === 'current');
    // 種類ごとに、選べる大きさとシーズンを入れ替える（選んでいたものが残っていれば、そのまま）
    const fillChoices = () => {
        const sz = size.value, se = season.value;
        size.replaceChildren(...sizesOf(k()).map((x) => h('option', { value: x }, SIZE_LABEL[x]())));
        if (sizesOf(k()).includes(sz))
            size.value = sz;
        // 予告は、予約したシーズン（なければいまのシーズン）。開催中・締切間近は、いまと予約。結果発表は、いまと終わったシーズン
        const list = choices.filter((x) => (k() === 'podium' ? x.kind !== 'scheduled' : x.kind !== 'past'));
        season.replaceChildren(...list.map((x) => h('option', { value: x.key }, seasonText(x))));
        if (list.some((x) => x.key === se))
            season.value = se;
        else
            season.value = (k() === 'teaser' ? list[0] : list.find((x) => x.kind === 'current') ?? list[0]).key;
        const announce = k() !== 'podium';
        for (const key of KEYS)
            fields[key].hidden = !announce && key !== 'title' && key !== 'sub';
        aboutPodium.hidden = announce;
        aboutAnnounce.hidden = !announce;
    };
    const today = day(new Date().toISOString());
    const defaults = () => {
        const c = chosen();
        if (k() === 'podium') {
            const d = podiumDefaults(c.label, today);
            return { tag: '', kicker: '', note: '', big: '', ...d };
        }
        return announceDefaults(k(), seasonVars(c, defaultEventName()));
    };
    // 文言は、種類やシーズンを選び直したら既定に入れ替える（自分で書き換えた欄は、そのまま）
    const edited = Object.fromEntries(KEYS.map((x) => [x, false]));
    const fillDefaults = (force) => {
        const d = defaults();
        for (const key of KEYS) {
            if (force)
                edited[key] = false;
            if (!edited[key])
                inputs[key].value = d[key];
        }
    };
    const text = () => Object.fromEntries(KEYS.map((x) => [x, inputs[x].value]));
    // 取ったデータ・絵は覚えておく（大きさや文言を変えても、取り直さない）
    const cache = new Map();
    const art = new Map();
    let fontsOk = true;
    let current = null; // いま見本に出している画像
    let token = 0;
    const fontWarn = () => tl('書体（DotGothic16・Silkscreen）を読み込めなかったので、手元の書体で描いています。ネットにつながる所で開き直すと、本来の書体で作れます。');
    const show = (img, kk, sz, label) => {
        img.className = 'banner-canvas';
        img.dataset.size = sz;
        img.dataset.kind = kk;
        img.setAttribute('role', 'img');
        img.setAttribute('aria-label', kk === 'podium' ? tl('{0} の結果発表の画像の見本', label) : tl('{0} の「{1}」の画像の見本', label, KIND_LABEL[kk]()));
        stage.replaceChildren(img);
        current = img;
        save.disabled = false;
        status.textContent = tl('{0}×{1} の PNG を作れます。', img.width, img.height);
    };
    const renderPodium = async (me) => {
        const key = season.value;
        let data = cache.get(key);
        if (!data) {
            const r = await fetch(`api/admin/podium?season=${encodeURIComponent(key)}`);
            const j = await r.json().catch(() => ({}));
            if (!r.ok)
                throw new Error(j.error ?? tl(`エラー {0}`, r.status));
            data = j;
            cache.set(key, data);
        }
        if (me !== token)
            return;
        const rank = { caseIds: data.caseIds, entrants: data.entrants, ...(data.standings ? { standings: data.standings } : {}) };
        // 3人未満のときは作らない
        if (podiumShort(rank)) {
            stage.replaceChildren();
            status.textContent = '';
            warn.textContent = tl('参加者が{0}人なので、表彰台の画像は作れません（3人以上で作れます）。', data.entrants.length);
            return;
        }
        // 順位の点は、シーズンの決まり（行動力の数え方）で変わる。順位表・討伐の画面と同じ決まりにそろえてから数える
        await getSeason().catch(() => null);
        if (me !== token)
            return;
        const t = text();
        fontsOk = await loadBannerFonts(podiumText(rank) + t.title + t.sub);
        if (me !== token)
            return;
        // 絵は、本来の書体で描けたときだけ覚えておく（読めなかったときは、次に描き直すとき読み直す）
        let a = art.get(`podium:${key}`);
        if (!a) {
            a = await podiumArt(rank);
            if (a && fontsOk)
                art.set(`podium:${key}`, a);
        }
        if (me !== token || !a)
            return;
        const sz = size.value;
        show(drawPodiumBanner(a, sz, { title: t.title, sub: t.sub }), 'podium', sz, chosen().label);
    };
    const renderAnnounce = async (me) => {
        const kk = k(), t = text();
        fontsOk = await loadBannerFonts(announceGlyphs(t));
        if (me !== token)
            return;
        // 絵に文字はないので、書体に関係なく覚えておく
        let a = art.get(kk);
        if (!a) {
            a = await announceArt(kk);
            art.set(kk, a);
        }
        if (me !== token)
            return;
        const sz = size.value;
        show(drawAnnounceBanner(a, kk, sz, t), kk, sz, chosen().label);
        const c = chosen();
        // 「?」が残っているあいだだけ知らせる（書き換えたら消す）
        if (kk === 'deadline' && !valid(c.end) && (t.big + t.sub).includes('?'))
            warn.textContent = tl('このシーズンには終了日時がないので、締切の日付と日数を「?」にしています。入力欄で書き換えてください。');
    };
    const render = async () => {
        const me = ++token;
        save.disabled = true;
        current = null;
        warn.textContent = '';
        status.textContent = tl('見本を作っています…');
        try {
            if (k() === 'podium')
                await renderPodium(me);
            else
                await renderAnnounce(me);
            if (me === token && current && !fontsOk)
                warn.textContent = [warn.textContent, fontWarn()].filter(Boolean).join(' '); // ほかの知らせは消さずに足す
        }
        catch (e) {
            if (me !== token)
                return;
            stage.replaceChildren();
            status.textContent = '';
            warn.textContent = e.message;
        }
    };
    // 文言を打っている間は、少し待ってから描き直す
    let timer = 0;
    const later = () => { clearTimeout(timer); timer = window.setTimeout(render, 200); };
    for (const key of KEYS)
        inputs[key].addEventListener('input', () => { edited[key] = true; later(); });
    kind.onchange = () => {
        // 種類ごとに意味の違う欄（見出し・大きな文字・小見出し・ひとこと）は、既定に戻す。大会の名前・題（シーズン名）は、書き換えていればそのまま
        for (const key of ['tag', 'big', 'sub', 'note'])
            edited[key] = false;
        fillChoices();
        fillDefaults(false);
        render();
    };
    season.onchange = () => { fillDefaults(false); render(); };
    size.onchange = () => render();
    reset.onclick = () => { fillDefaults(true); render(); };
    save.onclick = () => {
        if (!current)
            return;
        // 押したときの見本の種類と大きさ（PNG にするあいだに選び直されても変わらない）
        const name = bannerFileName(current.dataset.kind, current.dataset.size);
        current.toBlob((blob) => {
            if (!blob) {
                toast(tl('PNG にできませんでした'), 'err');
                return;
            }
            const a = h('a', { href: URL.createObjectURL(blob), download: name });
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        }, 'image/png');
    };
    fillChoices();
    fillDefaults(true);
    // 開いたときに、はじめて見本を作る（開かないあいだは、データも書体も読まない）
    const body = h('details', { class: 'fold' }, h('summary', {}, tl('作る画面を開く')), aboutAnnounce, aboutPodium, h('div', { class: 'grid2' }, field(tl('種類'), kind), field(tl('大きさ'), size), field(tl('シーズン'), season)), h('div', { class: 'grid2' }, ...KEYS.map((x) => fields[x])), h('div', { class: 'row-gap' }, reset), warn, status, stage, h('div', { class: 'row-gap' }, save));
    let started = false;
    body.addEventListener('toggle', () => { if (body.open && !started) {
        started = true;
        render();
    } });
    return h('section', { class: 'card admin-settings banner-maker' }, h('h3', {}, tl('画像を作る')), body);
}
//# sourceMappingURL=admin-images.js.map