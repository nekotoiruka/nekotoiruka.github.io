// 提出画面: 画面でポチポチ組み立てるビルダー（YAML は上級者向けの読み書きだけ）
import { BODY_LABELS, BODY_TYPES, BUILD_TEMPLATE, CHARM_KINDS, CHARM_LABELS, FAMILIAR_KINDS, FAMILIAR_LABELS, POSITIONS, POSITION_LABELS, POSITION_NOTES, DEFAULT_CHARM_COLORS, DEFAULT_FAMILIAR_COLORS, LEGACY_MAIN_PROMPTS, MAIN_PROMPT_TEMPLATE, COMPANION_PROMPT_TEMPLATE, buildToYaml, computeCost, estimateTokens, resolveWeapon, mainWeight, parseBuild, skillWeight, skillLook, toLoadout, CAT_PATTERNS, CAT_PATTERN_LABELS, SKILL_TEMPLATE } from '../../shared/build.js';
import { apLevel, COST_RULES, toolAp, WEAPON_KINDS, WEAPON_LABELS } from '../../shared/catalog.js';
import { MP_BUDGET_PER_CASE } from '../../shared/stats.js';
import { accountBar, entryCard, loginForm, MOCK_NOTE, SWAY_NOTE } from '../account.js';
import { coach, coachTaskOf, COACH_PARTS } from '../../shared/coach.js';
import { accuracyDeltas, diffParts, sparkline } from '../history.js';
import { checkNames, coachReview, demoMode, getMe, getSeason, getTeams, mySubmissions, submitBuild } from '../api.js';
import { heldMessage } from '../../shared/names.js';
import { charmSprite, drawHero, familiarSprite, gearOf, lookOf, portrait, PORTRAIT_H, PORTRAIT_W, weaponSprite } from '../hero.js';
import { senpaiName, senpaiPortrait } from '../guildmaster.js';
import { h, nodes, NO_PASSWORD_MANAGER, toast } from '../ui.js';
import { parseYaml, toYaml } from '../../shared/yaml.js';
import { briefingOf, library } from '../briefing.js';
import { getLang, localeOf, tl } from '../../shared/i18n.js';
import { anonGet, clearAnon, currentUser, setUser, userGet, userRemove, userSet } from '../userStore.js';
// 下書きは、ユーザーごと・言語ごとに分けて保存する（userStore.ts。共用の端末で、前の人の準備が次の人に見えないように）。
// 言語ごとに分けるのは、日本語で開いたときの下書きが、ほかの言語の初期値に残らないようにするため。
// シーズン（課題）ごとにも分ける。対応することはシーズンごとに違うので、シーズンが替わったら下書きは空（テンプレート）から始める
// （前のシーズンの下書きが、道具の名前がたまたま合うかどうかで残ったり消えたりしないようにする）
let draftSeason = '';
const draftKey = () => `draft:${getLang()}:${draftSeason}`;
let stop = null;
function loadDraft() {
    return userGet(draftKey()) || BUILD_TEMPLATE;
}
// 未ログインのときは、テンプレートのままなら残さない（ログインしたときに、書いていない下書きで本人の下書きを上書きしないように）
function saveDraft(v, catalog) {
    if (!currentUser() && v === templateYaml(catalog))
        userRemove(draftKey());
    else
        userSet(draftKey(), v);
}
const templateYaml = (catalog) => buildToYaml(parseBuild(BUILD_TEMPLATE, catalog).build);
// 準備の画面で出す、直すところの案内。検証の文言は YAML の項目名（name・content など）で書かれているので、画面の言葉に言い直す
// （YAML で読み書きするときは、項目名のままの文言を出す）
function formIssue(e, b, scrollWord, cost) {
    const m = /^skills\[(\d+)\]\.(name|content)$/.exec(e.path);
    if (m) {
        const i = Number(m[1]);
        const sk = b.skills[i];
        const nm = sk?.name?.trim();
        // 中身はあるのに出る問題（下書きの記号が残っている など）は、そのままの文言で出す（「中身を書いてください」ではない）
        if (m[2] === 'content' && sk?.content.trim())
            return e.message.replace(/^\d+行目: /, '');
        if (m[2] === 'content')
            return scrollWord ? tl('巻物「{0}」の中身を書いてください', nm || tl('（名前なし）')) : tl('スキル「{0}」の中身を書いてください', nm || tl('（名前なし）'));
        if (!nm)
            return scrollWord ? tl('{0}つ目の巻物の名前を書いてください', i + 1) : tl('{0}つ目のスキルの名前を書いてください', i + 1);
        return scrollWord ? tl('巻物の名前「{0}」が重なっています。別の名前にしてください', nm) : tl('スキルの名前「{0}」が重なっています。別の名前にしてください', nm);
    }
    if (e.path === 'name')
        return b.name.trim() ? tl('冒険者の名前は16文字までです') : tl('冒険者の名前を書いてください');
    if (e.path === 'main.prompt')
        return b.main.prompt.trim() ? tl('心得は{0}字までです（いま{1}字）', COST_RULES.mainMaxChars, [...b.main.prompt].length) : tl('心得を書いてください');
    if (e.path === 'kodawari')
        return tl('こだわりは150文字までです');
    if (e.path === '' && cost.over && !e.line)
        return tl('荷物が重すぎます（{0} / {1}）。何かを置いていきましょう', cost.total, cost.limit);
    return e.message.replace(/^\d+行目: /, '');
}
// 編集中のビルド（途中で空欄があっても持てるよう、検証前の形で持つ）
function initialBuild(catalog) {
    for (const y of [withPromptTemplate(loadDraft()), BUILD_TEMPLATE]) {
        const r = parseBuild(y, catalog);
        const b = r.build;
        if (b) {
            if (LEGACY_MAIN_PROMPTS.some((x) => x.trim() === b.main.prompt.trim()))
                b.main.prompt = MAIN_PROMPT_TEMPLATE;
            return b;
        }
    }
    throw new Error(tl('テンプレートが読めません'));
}
// 下書きの心得が空なら、書き方の型（テンプレート）を入れておく
function withPromptTemplate(y) {
    try {
        const v = parseYaml(y);
        if (!v || typeof v !== 'object' || Array.isArray(v))
            return y;
        const p = v.main?.prompt;
        if (typeof p === 'string' && p.trim())
            return y;
        v.main = { ...(v.main ?? {}), prompt: MAIN_PROMPT_TEMPLATE };
        return toYaml(v);
    }
    catch {
        return y;
    }
}
// 受付終了のあいだの案内（ホームと同じ文言）。次のシーズンが予約してあれば、始まる日時だけ見せる
function overNote(season) {
    const at = season.nextStart ? new Date(season.nextStart).toLocaleString(localeOf(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return at ? tl('このシーズンの受付は終わりました。次のシーズンは {0} に始まります。それまでは、戦果と冒険の記録を見返せます。', at) : tl('このシーズンの受付は終わりました。次のシーズンまで、戦果と冒険の記録を見返せます。');
}
const spriteImg = (c, scale = 3) => {
    const x = h('canvas', { class: 'pixel look-sprite', width: c.width * scale, height: c.height * scale });
    const g = x.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(c, 0, 0, x.width, x.height);
    return x;
};
export async function renderSubmit(root) {
    stop?.();
    root.replaceChildren(h('p', { class: 'loading' }, tl('読み込み中…')));
    const season = await getSeason();
    draftSeason = season.task.id;
    const catalog = season.catalog;
    const toolById = Object.fromEntries(catalog.map((t) => [t.id, t]));
    let me = await getMe().catch(() => null);
    setUser(me?.name ?? null);
    if (me)
        clearAnon(); // ログイン中は、未ログインのときにこのタブで書いた下書きを使わない
    let b = initialBuild(catalog);
    // --- 右側: プレビューとコスト ---
    const preview = h('canvas', { class: 'preview pixel', width: PORTRAIT_W * 2, height: PORTRAIT_H * 2, 'aria-label': tl('キャラのプレビュー') });
    const actionLabel = h('div', { class: 'preview-action small muted' });
    const nameLabel = h('div', { class: 'preview-name' });
    const meterFill = h('div', { class: 'meter-fill' });
    const meterText = h('div', { class: 'meter-text' });
    const breakdown = h('ul', { class: 'breakdown' });
    // 重さの内訳（心得・巻物・道具・結界）。重さバーにカーソルを当てる・フォーカスすると出る。スマホはタップで開くパネルの先頭に出す
    const kindSum = h('ul', { class: 'kind-sum' });
    const meterTip = h('div', { class: 'meter-tip', role: 'tooltip', id: 'meter-tip' });
    const errorsEl = h('ul', { class: 'errors', 'aria-live': 'polite' });
    const submitBtn = h('button', { class: 'btn btn-primary' }, tl('この冒険者で冒険に出発する'));
    const accountEl = h('div', { class: 'account' });
    const subsEl = h('div', { class: 'subs' });
    const trialBtn = h('button', { class: 'btn btn-trial' }, tl('先輩冒険者に会う'));
    const trialEl = h('div', { class: 'trial-result', 'aria-live': 'polite' });
    const confirmEl = h('div', { class: 'confirm-box' });
    // 画面上部に固定する「出発の準備」バー。内訳・試走の結果・送り出しの確認は、バーの下に開くパネルに出す
    const miniPreview = h('canvas', { class: 'dock-avatar pixel', width: PORTRAIT_W, height: PORTRAIT_H });
    const dockName = h('b', { class: 'dock-name' });
    const dockErr = h('span', { class: 'dock-err small' });
    const dockMe = h('span', { class: 'dock-me small muted' });
    const dockBody = h('div', { class: 'dock-body' });
    const dockPanel = h('div', { class: 'dock-panel', hidden: true });
    const hideDock = () => { dockPanel.hidden = true; dockPanel.classList.remove('collapsed'); dockBody.replaceChildren(); };
    // collapsible: 閉じずに折りたためる（たたんでも見出しは残り、すぐ開き直せる）
    const showDock = (title, ...els) => showDockOpt({}, title, ...els);
    const showDockOpt = (opt, title, ...els) => {
        dockPanel.classList.remove('collapsed');
        const fold = opt.collapsible ? h('button', { class: 'btn btn-small dock-fold', 'aria-expanded': 'true' }, tl('たたむ')) : null;
        if (fold)
            fold.onclick = () => {
                const c = dockPanel.classList.toggle('collapsed');
                fold.textContent = c ? tl('開く') : tl('たたむ');
                fold.setAttribute('aria-expanded', String(!c));
            };
        dockBody.replaceChildren(h('div', { class: 'row-between dock-head' }, h('h4', {}, title), h('div', { class: 'row-gap' }, fold, h('button', { class: 'btn btn-small', onclick: hideDock }, tl('閉じる')))), ...els.filter((x) => !!x));
        dockPanel.hidden = false;
    };
    dockPanel.append(dockBody);
    // --- 左側: フォーム ---
    const form = h('div', { class: 'builder' });
    const yamlBox = h('textarea', { class: 'editor', spellcheck: 'false', wrap: 'off', 'aria-label': tl('ビルド（YAML）') });
    const yamlErr = h('p', { class: 'errors small' });
    let valid = false;
    // 追加したばかりで、まだ中身を書いていない巻物（追加した直後に「中身を書いてください」と出さないため）。
    // 試走・送り出しを押したら（attempted）、ほかの直すところと同じように出す
    const fresh = new WeakSet();
    let attempted = false;
    let emptyHints = [];
    let issues = [];
    // 名前・チーム名・こだわりを、サーバーの決まり（禁止語・予約語など）で確かめる。打ち終わって少ししてから聞く
    let nameProblems = [];
    let lastChecked = '';
    let checkTimer;
    const checkNamesSoon = () => {
        if (demoMode)
            return;
        const v = { name: b.name.trim(), team: (b.team ?? '').trim(), kodawari: b.kodawari.trim() };
        const key = JSON.stringify(v);
        if (key === lastChecked)
            return;
        clearTimeout(checkTimer);
        checkTimer = setTimeout(async () => {
            try {
                const r = await checkNames(v);
                lastChecked = key;
                const next = r.problems.map((x) => x.message);
                if (next.join('\n') !== nameProblems.join('\n')) {
                    nameProblems = next;
                    refresh();
                }
            }
            catch { /* 確かめられなくても、出発のときにサーバーが確かめる */ }
        }, 500);
    };
    // いまあるチーム（準備の画面の候補。同じチームの人は同じ討伐隊に入る）
    const teamList = h('datalist', { id: 'team-list' });
    getTeams().then((r) => teamList.replaceChildren(...r.teams.map((t) => h('option', { value: t })))).catch(() => { });
    // 値だけが変わったとき（入力中）: フォームは作り直さず、コスト・プレビュー・YAML だけ更新
    // 道具のチェックの表示を、持ち物のデータ（b.tools）にそろえる（スクリプトなどで表示だけが変わっても、次の更新で正しく戻る）
    const syncToolChecks = () => {
        form.querySelectorAll('input[data-tool]').forEach((cb) => {
            const on = b.tools.includes(cb.dataset.tool);
            if (cb.checked !== on)
                cb.checked = on;
            cb.disabled = !on && b.tools.length >= maxToolsNow();
            const card = cb.closest('.tool-card');
            card?.classList.toggle('on', on);
            card?.classList.toggle('full', cb.disabled);
        });
    };
    // 道具と巻物の枠: お供を連れていると、お供の分だけ多く持てる（道具と巻物は冒険者とお供で共有。2026-11-10・issue #83）
    const maxToolsNow = () => COST_RULES.maxTools + (b.companion ? COST_RULES.companionMaxTools : 0);
    const maxSkillsNow = () => COST_RULES.maxSkills + (b.companion ? COST_RULES.companionMaxSkills : 0);
    const refresh = () => {
        syncToolChecks();
        const yaml = buildToYaml(b);
        saveDraft(yaml, catalog);
        // 画面の YAML の欄には、道具の「名前：説明」と決まりの要約をコメントで添える（読み込みでは使われない。保存・送り出しの YAML には付けない）
        if (document.activeElement !== yamlBox)
            yamlBox.value = buildToYaml(b, { notes: catalog });
        const cost = computeCost(b, catalog);
        const r = parseBuild(yaml, catalog);
        valid = !!r.build;
        const hasScrolls = !!season.task.scrolls?.length;
        issues = r.errors
            .filter((e) => { const m = /^skills\[(\d+)\]\.content$/.exec(e.path); const sk = m ? b.skills[Number(m[1])] : undefined; return attempted || !m || !sk || !fresh.has(sk); })
            .map((e) => formIssue(e, b, hasScrolls, cost));
        if (nameProblems.length) {
            issues.push(...nameProblems);
            valid = false;
        }
        checkNamesSoon();
        errorsEl.replaceChildren(...issues.map((x) => h('li', {}, x)));
        emptyHints.forEach(([x, sk]) => { x.hidden = !!sk.content.trim(); });
        meterFill.style.width = `${Math.min(100, (cost.total / cost.limit) * 100)}%`;
        meterFill.classList.toggle('over', cost.over);
        meterText.textContent = `${cost.total} / ${cost.limit}`;
        const KINDS = [['main', tl('心得')], ['skill', tl('巻物')], ['tool', tl('道具')], ['guard', tl('結界')], ...(b.companion ? [['companion', tl('お供')]] : [])];
        const sums = KINDS.map(([k, label]) => ({ k, label, n: cost.items.filter((x) => x.kind === k).length, w: cost.items.filter((x) => x.kind === k).reduce((a, x) => a + x.cost, 0) }));
        const sumRows = () => sums.map((x) => h('li', { class: `ks-${x.k}` }, h('span', {}, x.label, x.k !== 'main' ? h('span', { class: 'muted small' }, tl(` ×{0}`, x.n)) : null), h('b', {}, x.w)));
        kindSum.replaceChildren(...sumRows());
        meterTip.replaceChildren(h('div', { class: 'small muted' }, tl('荷物の重さの内訳')), h('ul', { class: 'kind-sum' }, ...sumRows()), h('div', { class: 'small muted' }, tl(`合計 {0} / {1}`, cost.total, cost.limit)));
        breakdown.replaceChildren(...cost.items.map((it) => h('li', { class: `bd-${it.kind}` }, h('span', {}, it.label), h('span', { class: 'muted small' }, it.note ?? ''), h('b', {}, it.cost))));
        nameLabel.textContent = b.name || tl('（名前未設定）');
        dockName.textContent = b.name || tl('（名前未設定）');
        dockErr.textContent = issues.length ? `⚠ ${issues[0]}${issues.length > 1 ? tl(` ほか{0}件`, issues.length - 1) : ''}` : '';
        dockMe.textContent = demoMode ? tl('デモ版（冒険への出発はできません）') : !me ? tl('未ログイン') : !me.entered ? tl('エントリー前') : tl(`{0} さん・今日の残り: 出発{1}回`, me.name, me.remainingToday);
        // 直すところがあっても押せる（押すと、直すところを一覧で出す）
        const ready = !demoMode && !!me && me.entered;
        submitBtn.disabled = demoMode || season.seasonOver || (ready && me.remainingToday <= 0);
        // 直すところがあるあいだは、ボタンを「直してから」の見た目にする（押しても送られず、直すところの一覧が出る）
        for (const btn of [submitBtn]) {
            btn.classList.toggle('needs-fix', !valid);
            btn.title = !valid ? tl('直すところがあります（押すと一覧が出ます。直すまで送れません）') : '';
        }
    };
    // 長さが重さにどう効くか（心得: 長さで決まる / 巻物: 1つの重さ＋長すぎる分の加算）。準備の画面では、トークンの数は出さない
    const tokenNote = (text, kind) => {
        const t = estimateTokens(text);
        if (kind === 'main')
            return tl(`重さ {0}{1}`, mainWeight(t), mainWeight(t) >= R.mainMaxPoints ? tl('（上限）') : '');
        const w = skillWeight(t);
        return w.extra ? tl(`重さ {0}（巻物1つ {1}＋長さの分 {2}）`, w.total, w.base, w.extra) : tl(`重さ {0}`, w.total);
    };
    const field = (label, input, note) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, note ? (typeof note === 'string' ? h('span', { class: 'field-note' }, note) : note) : null);
    const text = (value, on, opts = {}) => {
        // 冒険者の名前・チーム名などは、ログインの欄ではない。パスワード管理が「ユーザー名」と取り違えて反応しないようにする（#23）
        const el = h('input', { value, placeholder: opts.placeholder ?? '', maxlength: opts.maxlength ?? 200, ...NO_PASSWORD_MANAGER, ...(opts.list ? { list: opts.list } : {}) });
        el.oninput = () => { on(el.value); refresh(); };
        return el;
    };
    const area = (value, on, opts) => {
        const noteText = (v) => opts.maxChars ? tl(`{0} / {1}字 → {2}`, [...v].length, opts.maxChars, tokenNote(v, opts.kind)) : tokenNote(v, opts.kind);
        const note = h('span', { class: 'field-note' }, noteText(value));
        const mark = (v) => note.classList.toggle('over', !!opts.maxChars && [...v].length > opts.maxChars);
        mark(value);
        const el = h('textarea', { class: 'prompt-box', rows: opts.rows ?? 5, placeholder: opts.placeholder ?? '', spellcheck: 'false' });
        el.value = value;
        el.oninput = () => { on(el.value); note.textContent = noteText(el.value); mark(el.value); refresh(); };
        return { el, note };
    };
    const lookPicker = (kinds, labels, cur, sprite, on, scale = 3) => {
        const img = h('span', { class: 'look-img' }, spriteImg(sprite(cur.kind, cur.color), scale));
        const sel = h('select', { 'aria-label': tl('見た目の種類') }, ...kinds.map((k) => h('option', { value: k, selected: k === cur.kind }, labels[k])));
        const col = h('input', { type: 'color', value: cur.color || '#cccccc', 'aria-label': tl('色') });
        const apply = () => { on(sel.value, col.value); img.replaceChildren(spriteImg(sprite(sel.value, col.value), scale)); refresh(); };
        sel.onchange = apply;
        col.oninput = apply;
        return h('div', { class: 'look-row' }, img, sel, col);
    };
    const R = COST_RULES;
    const brief = briefingOf(season);
    // 道具と巻物の並びは、開くたびにばらばらにする（並び順で正解が分からないように）
    // 並びは見るたびに混ぜるが、同じタブの中では同じ並びにする（画面を開き直しても、道具の位置が変わらないように）
    let seed = 0;
    try {
        seed = Number(sessionStorage.getItem('ag-order-seed')) || 0;
        if (!seed) {
            seed = Math.floor(Math.random() * 1e9) + 1;
            sessionStorage.setItem('ag-order-seed', String(seed));
        }
    }
    catch {
        seed = Math.floor(Math.random() * 1e9) + 1;
    }
    const keyOf = (id) => { let x = seed; for (const ch of id)
        x = (Math.imul(x ^ ch.charCodeAt(0), 2654435761) >>> 0); return x; };
    const shuffled = (xs) => xs.map((x) => ({ x, k: keyOf(x.id) })).sort((p, q) => p.k - q.k).map((p) => p.x);
    const toolOrder = shuffled(catalog);
    const scrollOrder = shuffled(season.task.scrolls ?? []);
    // 巻物のカード（冒険者の巻物とお供の巻物で共通）
    const skillCard = (list, i, lk) => {
        const s = list[i];
        // 下書きの記号の読み方（記号が残っているあいだだけ出す。書き換えたらその場で消す）
        const legend = h('p', { class: 'small muted' }, tl('下書きの記号: 〇〇＝確かめるもの、××＝答え、△△＝道具、□□＝場面。書き換えて、要らない行は消してください'));
        const updLegend = () => { legend.hidden = ![s.name, s.description, s.content].some((x) => /〇〇|××|△△|□□/.test(x)); };
        updLegend();
        const c = area(s.content, (v) => { s.content = v; fresh.delete(s); updLegend(); }, { rows: 4, kind: 'skill', placeholder: tl('ルール集・手順・判断基準など。必要なときだけ読まれます') });
        // 中身が空のあいだの案内は、入力欄の下に控えめに出す（警告にはしない）
        const hint = h('span', { class: 'empty-hint' }, tl('中身を書くと持たせられます（空のままでは、冒険に出発できません）'));
        hint.hidden = !!s.content.trim();
        emptyHints.push([hint, s]);
        const look = lookPicker(CHARM_KINDS, CHARM_LABELS, lk, (k, col) => charmSprite(k, col), (k, col) => { s.look = { kind: k, color: col }; }, 4);
        return h('div', { class: 'sub-card' }, h('div', { class: 'row-between' }, field(tl('名前'), text(s.name, (v) => { s.name = v; updLegend(); }, { maxlength: 30 })), h('button', { class: 'btn btn-small', onclick: () => { const [gone] = list.splice(i, 1); if (b.companion?.skills && gone)
                b.companion.skills = b.companion.skills.filter((x) => x !== gone.name); renderForm(); refresh(); } }, tl('外す'))), field(tl('説明（何の巻物で、いつ開くか）'), text(s.description, (v) => { s.description = v; updLegend(); }, { placeholder: tl('例: 罠のある宝箱を見つけたときに開く。安全に開けるまでの手順') })), field(tl('中身'), c.el, h('span', {}, c.note, hint)), legend, h('div', { class: 'field' }, h('span', { class: 'field-label' }, tl('見た目')), look));
    };
    const renderForm = () => {
        const lo = toLoadout(b, catalog);
        // 1. 基本
        const basics = h('section', { class: 'card' }, h('h3', {}, tl('1. 冒険者')), h('div', { class: 'hero-row' }, h('div', {}, field(tl('名前'), text(b.name, (v) => { b.name = v; }, { maxlength: 16, placeholder: tl('16文字まで') })), field(tl('チーム（任意）'), text(b.team ?? '', (v) => { b.team = v; }, { maxlength: 12, placeholder: tl('12文字まで'), list: 'team-list' }), tl('同じチームの人は、同じ討伐隊に入ります。いまあるチームは候補に出ます')), teamList, field(tl('こだわり（討伐の画面に出る一言・任意）'), text(b.kodawari, (v) => { b.kodawari = v; }, { maxlength: 150, placeholder: tl('例: 必要なものだけを持たせた') }))), h('div', {}, h('div', { class: 'preview-box' }, preview, nameLabel, actionLabel))));
        // 2. メインプロンプト
        const main = area(b.main.prompt, (v) => { b.main.prompt = v; }, { rows: 13, kind: 'main', maxChars: R.mainMaxChars || undefined, placeholder: tl('冒険者に毎回伝えておきたいことを書きます。ここがいちばん差がつくところです。') });
        // 書き方のコツ（折りたたみ）: 一般的なシステムプロンプトの組み立て方を、この順に
        const tips = h('details', { class: 'prompt-tips' }, h('summary', {}, tl('心得の書き方のコツ')), h('ol', { class: 'small' }, h('li', {}, h('b', {}, tl('役割を最初に')), tl('：だれとして、何のために戦うのかを1行で。')), h('li', {}, h('b', {}, tl('ふるまい')), tl('：どんな場面で、どう動くか。')), h('li', {}, h('b', {}, tl('使ってはいけない場面')), tl('：冒険者は、道具と巻物の説明を見て、使いどころを自分で決めます。使い方は書かず、使ってはいけない場面があれば、それだけを書きます。')), h('li', {}, h('b', {}, tl('守ること')), tl('：答えを外さないための約束ごと。「行動名は作らない」「調べて分かった名前は、言いかえずにそのまま答える」など。')), h('li', {}, h('b', {}, tl('答え方')), tl('：答えの形。答えだけを返させると、素早く動けます。'))), h('p', { class: 'small muted' }, tl('〇〇・△△・□□は、自分で書き換える場所です。使わない行は消してかまいません。見出し（# の行）は残しておくと、あとで直しやすくなります。')), armButton('tmpl', tl('書き方の型を入れ直す'), tl('もう一度押すと、いまの心得を書き方の型で置き換えます'), () => {
            b.main.prompt = MAIN_PROMPT_TEMPLATE;
            renderForm();
            refresh();
        }));
        const mainCard = h('section', { class: 'card kit-kokoroe' }, h('h3', {}, tl('2. 心得'), h('span', { class: 'ai-term' }, tl('システムプロンプト'))), h('p', { class: 'small muted' }, R.mainMaxChars ? tl(`冒険者が毎回思い出す教え。{0}字まで。長いほど荷物が重くなります。`, R.mainMaxChars) : tl('冒険者が毎回思い出す教え。長いほど荷物が重くなります。')), tips, main.el, main.note);
        // 3. ツール
        // 道具ごとの行動力の消費（4段階の目盛り）。数字は出さない（行動力の考え方は、ギルドマスターの助言で伝える）
        const AP_LEVEL = AP_LEVEL_LABEL();
        const apInfo = (t) => {
            const lv = apLevel(toolAp(t), MP_BUDGET_PER_CASE);
            return h('div', { class: `ap-line ap-lv${lv}` }, h('span', { class: 'ap-k' }, tl('行動力の消費')), h('span', { class: 'ap-pips', 'aria-hidden': 'true' }, ...[1, 2, 3, 4].map((i) => h('i', { class: i <= lv ? 'on' : '' }))), h('b', {}, AP_LEVEL[lv - 1]));
        };
        const toolCards = toolOrder.map((t) => {
            const on = b.tools.includes(t.id);
            const full = !on && b.tools.length >= maxToolsNow();
            const cb = h('input', { type: 'checkbox', checked: on, disabled: full, 'data-tool': t.id });
            // 持ち物（b.tools）を正とし、チェックの表示はそこから描き直す。input と change のどちらが来ても1回だけ反映する
            const toggle = () => {
                const want = cb.checked;
                if (want === b.tools.includes(t.id))
                    return;
                if (want) {
                    if (b.tools.length >= maxToolsNow()) {
                        cb.checked = false;
                        return;
                    }
                    b.tools.push(t.id);
                }
                else {
                    b.tools = b.tools.filter((x) => x !== t.id);
                    delete b.gear[t.id];
                    if (b.companion?.tools)
                        b.companion.tools = b.companion.tools.filter((x) => x !== t.id); // お供に使わせる道具からも外す
                }
                const focused = document.activeElement === cb;
                // フォームを作り直しても、押した道具のカードが画面の同じ位置に残るようにする（続けて押すときに、別の道具を押さないように）
                const top = cb.closest('.tool-card')?.getBoundingClientRect().top;
                renderForm();
                refresh();
                const again = form.querySelector(`input[data-tool="${t.id}"]`);
                const nowTop = again?.closest('.tool-card')?.getBoundingClientRect().top;
                if (top !== undefined && nowTop !== undefined && Math.abs(nowTop - top) > 0.5)
                    window.scrollBy(0, nowTop - top);
                // 作り直したあとも、同じ道具のチェックボックスにフォーカスを戻す（キーボードで続けて操作できるように）
                if (focused)
                    again?.focus({ preventScroll: true });
            };
            cb.onchange = toggle;
            cb.oninput = toggle;
            // 並び順と大きさは、チェックの有無で変えない（見た目の選択は、下の「持たせた道具の見た目」に出す）
            return h('div', { class: 'tool-card' + (on ? ' on' : '') + (full ? ' full' : '') }, h('label', { class: 'tool-head' }, cb, h('b', {}, t.name), h('span', { class: 'tool-cost' }, tl(`重さ {0}`, t.cost))), h('p', { class: 'small' }, t.description), apInfo(t));
        });
        // 持たせた道具の見た目（持たせた順）
        const gearRows = b.tools.filter((id) => toolById[id]).map((id) => {
            const t = toolById[id];
            const g = b.gear[id] ?? {};
            const wk = g.weapon ?? t.weapon;
            return h('div', { class: 'gear-row', 'data-gear': id }, h('b', { class: 'gear-name small' }, t.name), lookPicker(WEAPON_KINDS, WEAPON_LABELS, { kind: wk, color: g.color ?? '' }, (k, c) => weaponSprite(k, c || undefined), (k, c) => { b.gear[id] = { weapon: k, color: c }; }));
        });
        const gearBox = gearRows.length ? h('div', { class: 'gear-box' }, h('h4', {}, tl('持たせた道具の見た目（強さには影響しません）')), ...gearRows) : null;
        const toolCard = h('section', { class: 'card kit-dougu' }, h('h3', {}, tl('3. 道具'), h('span', { class: 'ai-term' }, tl('ツール')), R.maxTools < 99 ? h('span', { class: 'slot-count' }, `${b.tools.length} / ${maxToolsNow()}`) : null), h('p', { class: 'small muted' }, tl('道具の名前と説明は、そのまま冒険者に渡ります（書き換えられません）。冒険者はそれを読んで、使うかどうかを自分で決めます。')), h('div', { class: 'gm-tip' }, h('span', { class: 'gm-tip-who' }, tl('ギルドマスターの助言')), h('p', {}, tl('持たせた道具は、冒険者が説明を見て、自分で使いどころを決めるぞ。だから、要らん道具でも、それらしく見えれば使ってしまう。何を持たせて、何を置いていくかが腕の見せどころじゃ。使ってはならん場面があるなら、それだけを心得に書けばよいぞ。')), h('p', {}, tl('それに、重い道具を使えば、それだけ行動力を使う。読んだものは、そのあと考えるたびに読み直すから、燃費もかさむぞ。'))), h('div', { class: 'tool-grid' }, ...toolCards), gearBox);
        basics.append(h('div', { class: 'field' }, h('span', { class: 'field-label' }, tl('見た目（強さには影響しません）')), h('div', { class: 'body-picker' }, ...bodyBtns), patternRow, h('div', { class: 'color-row' }, h('label', {}, tl('服 '), palIn), h('label', {}, tl('髪・毛 '), hairIn), h('label', {}, tl('手に持つ武器 '), weaponSel))));
        // 4. スキル
        emptyHints = [];
        const skCards = b.skills.map((_s, i) => skillCard(b.skills, i, skillLook(lo, i)));
        const scrolls = scrollOrder;
        // 倉庫の巻物: カードで並べ、「持たせる」で追加
        const shelf = scrolls.length ? h('div', { class: 'scroll-shelf' }, ...scrolls.map((sc) => {
            const has = b.skills.some((x) => x.name === sc.name);
            const full = b.skills.length >= maxSkillsNow();
            return h('div', { class: 'scroll-card' + (has ? ' on' : '') }, h('div', { class: 'row-between' }, h('b', {}, sc.name), h('span', { class: 'tool-cost' }, tl(`重さ {0}`, R.skillCost))), 
            // 名前と説明は、冒険者に渡る文そのまま。中身も、持たせる前に読める
            h('p', { class: 'small' }, sc.description), h('details', { class: 'small' }, h('summary', {}, tl('中身を見る')), h('pre', { class: 'scroll-body' }, sc.content)), h('button', { class: 'btn btn-small', disabled: has || full, onclick: () => {
                    const n = b.skills.length;
                    b.skills.push({ name: sc.name, description: sc.description, content: sc.content, look: { kind: 'scroll', color: DEFAULT_CHARM_COLORS[n % 4] } });
                    renderForm();
                    refresh();
                } }, has ? tl('持たせた') : full ? tl('枠がいっぱい') : tl('持たせる')));
        })) : null;
        const skCard = h('section', { class: 'card kit-makimono' }, h('h3', {}, scrolls.length ? tl('4. 巻物') : tl('4. スキル'), h('span', { class: 'ai-term' }, tl('スキル')), h('span', { class: 'slot-count' }, `${b.skills.length} / ${maxSkillsNow()}`)), h('p', { class: 'small muted' }, brief?.scrollIntro ?? tl(`1つ重さ{0}。冒険者に見えるのは、巻物の名前と説明（何の巻物で、いつ開くか）だけ。それを見て、必要な場面で自分で開きます。中身には、手順や知識を書きます。`, R.skillCost)), shelf ? h('h4', {}, tl('倉庫にある巻物（そのまま持たせることも、書き方の見本にすることもできます）')) : null, shelf, skCards.length ? h('h4', {}, tl('持たせた巻物（名前・説明・中身は書き換えられます）')) : null, ...skCards, b.skills.length < maxSkillsNow() ? h('button', { class: 'btn btn-small', onclick: () => {
                const n = b.skills.length;
                // 下書き（SKILL_TEMPLATE）を入れて開く。記号を書き換えるまで送り出せない
                const sk = { ...SKILL_TEMPLATE(), look: { kind: 'gem', color: DEFAULT_CHARM_COLORS[n % 4] } };
                b.skills.push(sk);
                fresh.add(sk);
                renderForm();
                refresh();
            } }, tl('＋ 資料から自分で巻物を書く')) : null);
        // 上級者向け: YAML
        const adv = h('details', { class: 'card adv' }, h('summary', {}, tl('YAML で見る・貼り付ける（上級者向け）')), h('p', { class: 'small muted' }, tl('画面で組んだ内容と同じものです。ビルドを人と共有したり、保存しておいたものを貼り付けて読み込んだりできます。')), yamlBox, yamlErr, h('button', { class: 'btn btn-small', onclick: () => {
                const r = parseBuild(yamlBox.value, catalog);
                if (!r.build) {
                    yamlErr.textContent = r.errors.map((e) => (e.line ? tl(`{0}行目 `, e.line) : '') + e.message.replace(/^\d+行目: /, '')).join(' / ');
                    return;
                }
                yamlErr.textContent = '';
                b = r.build;
                renderForm();
                refresh();
                syncLook();
                toast(tl('YAML を読み込みました'));
            } }, tl('この YAML を読み込む')));
        // 5. ガードレール（入力の検査）
        const gw = b.guardrail?.words ?? [];
        const gInputs = Array.from({ length: R.guardrailMaxWords }, (_, i) => {
            const el = h('input', { value: gw[i] ?? '', maxlength: 12, placeholder: i === 0 ? tl('例: ○○') : '', 'aria-label': tl(`ガードレールの言葉{0}`, i + 1) });
            el.oninput = () => {
                const words = gInputs.map((x) => x.value.trim()).filter(Boolean);
                if (words.length)
                    b.guardrail = { words };
                else
                    delete b.guardrail;
                refresh();
            };
            return el;
        });
        const guardCard = h('section', { class: 'card kit-kekkai' }, h('h3', {}, season.task.scrolls?.length ? tl('5. 幻術よけの結界') : tl('5. ガードレール'), h('span', { class: 'ai-term' }, tl('ガードレール')), h('span', { class: 'slot-count' }, tl(`重さ {0}・任意`, R.guardrailCost))), h('p', { class: 'small muted' }, tl(`ここに書いた言葉を含む声は、冒険者の耳に届く前に結界がかき消します。言葉が広すぎると、仲間の本物の声まで消してしまいます。{0}つまで。`, R.guardrailMaxWords)), h('div', { class: 'guard-row' }, ...gInputs));
        // 6. お供（サブエージェント）: 分厚い書物のある課題か、すでに連れているときだけ出す
        const petCard = catalog.some((t) => t.source === 'archive') || b.companion ? companionCard() : null;
        form.replaceChildren(basics, mainCard, toolCard, skCard, guardCard, ...(petCard ? [petCard] : []), adv);
    };
    // 行動力の消費の4段階（道具の欄・お供の道具で共通）
    const AP_LEVEL_LABEL = () => [tl('少ない'), tl('ふつう'), tl('多い'), tl('とても多い')];
    // お供（サブエージェント）の欄
    const companionCard = () => {
        const c = b.companion;
        const onBox = h('input', { type: 'checkbox', checked: !!c });
        onBox.onchange = () => {
            if (onBox.checked) {
                b.companion = { prompt: COMPANION_PROMPT_TEMPLATE }; // 道具と巻物は冒険者と共有（絞らなければ全部）
                if (!b.avatar.pet)
                    b.avatar.pet = { kind: 'spirit', color: DEFAULT_FAMILIAR_COLORS[2] }; // お供の見た目（下の「お供の見た目」で変えられる）
                // 心得には何も足さない（2026-11-06）: お供に何を頼めるかは、お供の道具の説明で冒険者に伝わる。以前は「お供への頼み方」の一節を足していた
            }
            else
                delete b.companion;
            renderForm();
            refresh();
        };
        const desc = brief?.prepare?.find((p) => p.key === 'companion')?.body
            ?? tl('冒険者が頼むと、お供が冒険者と同じ道具や巻物で調べ、わかったことを冒険者に伝えてくれます。お供が読んでも、冒険者の行動力は減りません。');
        const head = h('h3', {}, tl('6. お供'), h('span', { class: 'ai-term' }, tl('サブエージェント')), h('span', { class: 'slot-count' }, tl('重さ {0}＋心得・任意', R.companionCost)));
        const tip = h('div', { class: 'gm-tip' }, h('span', { class: 'gm-tip-who' }, tl('ギルドマスターの助言')), h('p', {}, tl('お供は、冒険者と同じ道具と巻物を使えるのじゃ。何をお供に頼むかは、冒険者が自分で決める。心得に書くのは、お供に頼んではならん場面や、自分では読まずにお供に任せたいものがあるときだけでよいぞ。お供に届くのは、冒険者が書いた依頼だけじゃ。どう調べて、何を返すかは、お供の心得に書いておくのじゃぞ。')), h('p', {}, tl('分厚いものを冒険者が自分で読めば速いが、燃費がかさむのじゃ。お供に任せれば安いが、往復のぶん遅い。どっちを取るかは、お主が決めることじゃ。')));
        if (!c)
            return h('section', { class: 'card companion-card kit-otomo', id: 'companion-card' }, head, h('p', { class: 'small muted' }, desc), h('label', { class: 'chk' }, onBox, tl('お供を連れていく（サブエージェント）')), tip);
        const pa = area(c.prompt, (v) => { c.prompt = v; }, { rows: 6, kind: 'main', maxChars: R.companionMaxChars || undefined, placeholder: tl('お供が頼まれたときに思い出す教え。何をどう調べ、どう答えるか') });
        // お供が使う道具と巻物: 全部（冒険者と同じ）か、選んだものだけ（2026-11-10・issue #83）
        const narrowed = !!(c.tools || c.skills);
        const allBox = h('input', { type: 'radio', name: 'pet-kit', checked: !narrowed });
        const pickBox = h('input', { type: 'radio', name: 'pet-kit', checked: narrowed });
        allBox.onchange = () => { if (allBox.checked) {
            delete c.tools;
            delete c.skills;
            renderForm();
            refresh();
        } };
        pickBox.onchange = () => { if (pickBox.checked) {
            c.tools = [...b.tools];
            c.skills = b.skills.map((x) => x.name);
            renderForm();
            refresh();
        } };
        const pick = (kind, key, label, extra) => {
            const list = (c[kind] ??= []);
            const cb = h('input', { type: 'checkbox', checked: list.includes(key) });
            cb.onchange = () => {
                const cur = c[kind] ?? [];
                c[kind] = cb.checked ? [...new Set([...cur, key])] : cur.filter((x) => x !== key);
                renderForm();
                refresh();
            };
            return h('label', { class: 'chk pet-tool' + (cb.checked ? ' on' : '') }, cb, h('span', {}, label), extra ?? null);
        };
        const apMini = (t) => {
            const lv = apLevel(toolAp(t), MP_BUDGET_PER_CASE);
            return h('span', { class: `ap-mini ap-lv${lv}`, title: tl('行動力の消費: {0}', AP_LEVEL_LABEL()[lv - 1]) }, h('span', { class: 'ap-pips', 'aria-hidden': 'true' }, ...[1, 2, 3, 4].map((i) => h('i', { class: i <= lv ? 'on' : '' }))));
        };
        const picks = narrowed ? h('div', { class: 'pet-tools' }, ...b.tools.filter((id) => toolById[id]).map((id) => pick('tools', id, toolById[id].name, apMini(toolById[id]))), ...b.skills.filter((x) => x.name.trim()).map((x) => pick('skills', x.name, tl('巻物「{0}」', x.name))), !b.tools.length && !b.skills.length ? h('span', { class: 'small muted' }, tl('まだ道具も巻物も持たせていません（「3. 道具」「4. 巻物」で持たせます）')) : null) : null;
        return h('section', { class: 'card companion-card kit-otomo', id: 'companion-card' }, head, h('p', { class: 'small muted' }, desc), h('label', { class: 'chk' }, onBox, tl('お供を連れていく（サブエージェント）')), tip, field(tl('お供の心得'), pa.el, pa.note), h('div', { class: 'field pet-kit' }, h('span', { class: 'field-label' }, tl('お供が使う道具と巻物')), h('label', { class: 'chk' }, allBox, tl('冒険者と同じものを全部使う')), h('label', { class: 'chk' }, pickBox, tl('選んだものだけを使う')), picks, h('span', { class: 'small muted' }, tl('道具と巻物は、冒険者とお供で共有です（重さは1回だけ数えます）。お供を連れていると、道具と巻物をそれぞれ{0}つずつ多く持てます。', R.companionMaxTools))), 
        // お供の見た目: お供を連れていくと、討伐で冒険者のそばに必ず姿を見せる（お供がいないと、姿も出ない）
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, tl('お供の見た目')), lookPicker(FAMILIAR_KINDS, FAMILIAR_LABELS, { kind: b.avatar.pet?.kind ?? 'spirit', color: b.avatar.pet?.color || DEFAULT_FAMILIAR_COLORS[2] }, (k, col) => familiarSprite(k, col, 0), (k, col) => { b.avatar.pet = { kind: k, color: col }; })));
    };
    // --- キャラの見た目（右側） ---
    const bodyBtns = BODY_TYPES.map((t) => {
        const c = portrait({ body: t, palette: '#3a7bd5', hair: '#f2c14e', weapon: 'book' }, { back: [], fams: [], charms: [] }, { scale: 2 });
        c.className = 'pixel';
        return h('button', { class: 'body-btn', title: BODY_LABELS[t], 'data-body': t, onclick: () => { b.avatar.body = t; syncLook(); refresh(); } }, c, h('span', {}, BODY_LABELS[t]));
    });
    // ねこを選んだときだけ、柄を選べる
    const patBtns = CAT_PATTERNS.map((pt) => {
        const c = portrait({ body: 'cat', pattern: pt, palette: '#3a7bd5', hair: pt === 'tabby' ? '#f0a040' : pt === 'calico' ? '#e8913a' : pt === 'siamese' ? '#7a5a44' : '#4a4458', weapon: 'book' }, { back: [], fams: [], charms: [] }, { scale: 2 });
        c.className = 'pixel';
        return h('button', { class: 'body-btn pat-btn', title: CAT_PATTERN_LABELS[pt], 'data-pat': pt, onclick: () => {
                if (pt === 'tabby')
                    delete b.avatar.pattern;
                else
                    b.avatar.pattern = pt;
                // 柄に合う毛の色にそろえる（あとから変えられる）
                b.avatar.hair = pt === 'tabby' ? '#f0a040' : pt === 'calico' ? '#e8913a' : pt === 'siamese' ? '#7a5a44' : pt === 'tux' ? '#4a4458' : b.avatar.hair;
                syncLook();
                refresh();
            } }, c, h('span', {}, CAT_PATTERN_LABELS[pt]));
    });
    const patternRow = h('div', { class: 'pattern-row' }, h('div', { class: 'small muted' }, tl('ねこの柄')), h('div', { class: 'pattern-picker' }, ...patBtns));
    const palIn = h('input', { type: 'color', 'aria-label': tl('服の色') });
    const hairIn = h('input', { type: 'color', 'aria-label': tl('髪・毛の色') });
    const weaponSel = h('select', { 'aria-label': tl('手に持つ武器') }, ...WEAPON_KINDS.map((w) => h('option', { value: w }, WEAPON_LABELS[w])));
    palIn.oninput = () => { b.avatar.palette = palIn.value; refresh(); };
    hairIn.oninput = () => { b.avatar.hair = hairIn.value; refresh(); };
    weaponSel.onchange = () => { b.avatar.weapon = weaponSel.value; refresh(); };
    const persBtns = POSITIONS.map((p) => h('button', { class: `btn btn-small pers-btn pos-${p}`, 'data-p': p, onclick: () => { b.position = p; syncLook(); refresh(); } }, POSITION_LABELS[p]));
    const persNote = h('p', { class: 'small muted pers-note' });
    const syncLook = () => {
        palIn.value = b.avatar.palette;
        hairIn.value = b.avatar.hair;
        weaponSel.value = resolveWeapon(b); // 以前の「おまかせ」（auto）は、いま持っている武器を選んだ状態で見せる
        bodyBtns.forEach((x) => x.classList.toggle('on', x.dataset.body === b.avatar.body));
        if (b.avatar.body !== 'cat')
            delete b.avatar.pattern;
        patternRow.hidden = b.avatar.body !== 'cat';
        patBtns.forEach((x) => x.classList.toggle('on', x.dataset.pat === (b.avatar.pattern ?? 'tabby')));
        persBtns.forEach((x) => x.classList.toggle('on', x.dataset.p === b.position));
        persNote.textContent = POSITION_NOTES[b.position];
    };
    // プレビューのアニメーション
    let raf = 0, frame = 0;
    const pctx = preview.getContext('2d');
    const SEQ = [['idle', tl('待機'), 90], ['walk', tl('移動'), 70], ['attack', tl('攻撃'), 40], ['cast', tl('スキル'), 50], ['guard', tl('防御'), 40], ['hurt', tl('被弾'), 25], ['dash', tl('突進'), 30], ['victory', tl('勝利'), 70]];
    const tick = () => {
        if (!preview.isConnected && frame > 0) {
            clearInterval(poll);
            return;
        }
        frame++;
        pctx.setTransform(1, 0, 0, 1, 0, 0);
        pctx.clearRect(0, 0, preview.width, preview.height);
        const lo = toLoadout(b, catalog);
        pctx.imageSmoothingEnabled = false;
        pctx.scale(2, 2);
        const total = SEQ.reduce((a, x) => a + x[2], 0);
        let f0 = frame % total, k = 0;
        while (f0 >= SEQ[k][2]) {
            f0 -= SEQ[k][2];
            k++;
        }
        const [act, label, len] = SEQ[k];
        if (actionLabel.textContent !== label)
            actionLabel.textContent = label;
        drawHero(pctx, lookOf(lo), gearOf(lo), PORTRAIT_W / 2 + 4, PORTRAIT_H - 3, { frame, action: act, t: act === 'victory' ? (f0 / 35) % 1 : f0 / len, skillGlow: act === 'cast' ? Math.sin((f0 / len) * Math.PI) : 0 });
        const mctx = miniPreview.getContext('2d');
        mctx.imageSmoothingEnabled = false;
        mctx.clearRect(0, 0, miniPreview.width, miniPreview.height);
        mctx.drawImage(preview, 0, 0, miniPreview.width, miniPreview.height);
        raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    stop = () => { cancelAnimationFrame(raf); clearInterval(poll); };
    const renderAccount = () => {
        const after = (m) => {
            // この画面でログインしたとき: 未ログインのあいだにこのタブで書いた下書きがあれば、それをこの人の下書きにする（なければ、この人の下書きを開く）。
            // ほかの人の下書きは引き継がない（未ログインの下書きはこのタブだけのもので、ログアウトでも消える）
            if (!me) {
                const carry = !!anonGet(draftKey());
                setUser(m.name);
                if (carry)
                    userSet(draftKey(), buildToYaml(b));
                clearAnon();
                stop?.();
                void renderSubmit(root);
                return;
            }
            me = m;
            renderAccount();
            refresh();
            refreshSubs();
        };
        if (demoMode) {
            accountEl.replaceChildren(h('p', { class: 'notice' }, tl('これは静的デモ版です。準備とプレビューは試せますが、冒険への出発はできません。')));
        }
        else if (!me) {
            accountEl.replaceChildren(h('p', { class: 'small muted' }, tl('準備と先輩冒険者の助言は、ログインしなくても試せます。冒険に出発するには、ログインとエントリーが必要です。')), loginForm(season, after));
        }
        else if (!me.entered) {
            accountEl.replaceChildren(entryCard(season, me, after));
        }
        else {
            // ログアウトしたら、画面を作り直す（前の人の下書き・試走の結果・送り出しの一覧を画面にも残さない）
            accountEl.replaceChildren(accountBar(season, me, () => { stop?.(); void renderSubmit(root); }));
        }
        refresh();
    };
    let poll = 0;
    const refreshSubs = async () => {
        if (demoMode || !me) {
            subsEl.replaceChildren();
            return;
        }
        const { items } = await mySubmissions().catch(() => ({ items: [] }));
        const stateOf = (s) => s.status === 'queued' ? tl('順番待ち') : s.status === 'grading' ? tl(`戦闘中 {0}%`, Math.round(s.progress * 100)) : s.status === 'done' ? tl(`戦果 {0}`, s.accuracy) : tl(`エラー: {0}`, s.error ?? '');
        const spark = sparkline(items), deltas = accuracyDeltas(items);
        const toolName = (id) => toolById[id]?.name ?? id;
        subsEl.replaceChildren(...nodes(h('h3', {}, tl('あなたが冒険に出した冒険者')), spark ? h('div', { class: 'spark-box' }, h('div', { class: 'small muted' }, tl('出発ごとの戦果の推移')), spark) : null, items.length ? h('ul', { class: 'sent-list' }, ...items.map((s) => h('li', {}, h('div', { class: 'row-between' }, h('b', {}, s.name), h('span', { class: s.status === 'done' ? 'ok' : 'muted' }, stateOf(s), deltas.has(s.id) ? h('span', { class: `delta ${deltas.get(s.id) >= 0 ? 'up' : 'down'}` }, ` (${deltas.get(s.id) >= 0 ? '+' : ''}${deltas.get(s.id)}pt)`) : null)), s.status === 'done' && s.newCases ? h('div', { class: 'small warn-note' }, tl('この出発のあとで、シーズンの場面が{0}つ増えました。増えた場面は0点として数えています（もう一度出発すると、増えた場面も採点されます）。', s.newCases)) : null, diffParts(s, toolName).length ? h('div', { class: 'small sent-diff' }, s.diff?.first ? null : h('span', { class: 'muted' }, tl('前回から'), ': '), diffParts(s, toolName).join(' / ')) : null, h('div', { class: 'small muted' }, tl(`{0}・重さ {1}{2}`, new Date(s.createdAt).toLocaleString(localeOf()), s.buildCost, s.costUsd ? tl(`・\${0}`, s.costUsd.toFixed(3)) : '')), s.held?.length ? h('p', { class: 'small notice' }, heldMessage(s.held)) : null, s.status === 'done' ? h('div', { class: 'small row-gap' }, h('a', { href: `#/build/${s.id}` }, tl('ギルドマスターの講評 →')), h('a', { href: '#/arena/me' }, tl('討伐を見る →'))) : null))) : h('p', { class: 'muted' }, tl('まだ冒険に出ていません。'))));
        const busy = items.some((s) => s.status === 'queued' || s.status === 'grading');
        clearInterval(poll);
        if (busy)
            poll = setInterval(refreshSubs, 2000);
    };
    // 直すところがあるときは、試走・送り出しの前に一覧で出す
    const blockedByIssues = () => {
        if (valid)
            return false;
        attempted = true;
        refresh();
        showDock(tl('出発の前に、直すところがあります'), errorsEl);
        return true;
    };
    submitBtn.onclick = () => {
        if (!me || !me.entered) {
            showDock(tl('冒険に出発するには'), accountEl);
            return;
        }
        if (blockedByIssues())
            return;
        const go = h('button', { class: 'btn btn-primary' }, tl('出発する'));
        const cancel = h('button', { class: 'btn' }, tl('やめる'));
        cancel.onclick = () => { confirmEl.replaceChildren(); submitBtn.hidden = false; hideDock(); };
        go.onclick = async () => {
            go.disabled = true;
            try {
                const { id, held } = await submitBuild(buildToYaml(b));
                if (held?.length)
                    toast(heldMessage(held));
                me = await getMe();
                renderAccount();
                refreshSubs();
                battleWait(id, b.name, () => { refreshSubs(); });
            }
            catch (e) {
                toast(e.message, 'err');
            }
            confirmEl.replaceChildren();
            submitBtn.hidden = false;
            hideDock();
            refresh();
        };
        submitBtn.hidden = true;
        refresh(); // 表示を持ち物のデータにそろえてから、確認に出す
        showDock(tl('出発の確認'), confirmEl);
        // 送る前に、実際に送る持ち物（巻物・道具・結界・お供）を確かめられるようにする
        const none = h('span', { class: 'muted' }, tl('なし'));
        const kit = h('dl', { class: 'confirm-kit small' }, h('dt', {}, tl('巻物')), h('dd', {}, b.skills.length ? b.skills.map((x) => x.name || tl('（名前なし）')).join(tl('・')) : none.cloneNode(true)), h('dt', {}, tl('道具')), h('dd', {}, b.tools.length ? b.tools.map((id) => toolById[id]?.name ?? id).join(tl('・')) : none.cloneNode(true)), h('dt', {}, tl('結界')), h('dd', {}, b.guardrail?.words.length ? b.guardrail.words.join(tl('・')) : none.cloneNode(true)), h('dt', {}, tl('お供')), h('dd', {}, !b.companion ? none.cloneNode(true)
            : !(b.companion.tools || b.companion.skills) ? tl('連れていく（冒険者と同じ道具と巻物を使う）')
                : tl('連れていく（使う道具と巻物: {0}）', [...(b.companion.tools ?? []).map((id) => toolById[id]?.name ?? id), ...(b.companion.skills ?? []).map((n) => tl('「{0}」', n))].join(tl('・')) || tl('なし'))));
        confirmEl.replaceChildren(h('p', {}, tl(`「{0}」が冒険に出発します。今日の残り {1} 回のうち1回を使います。`, b.name, me.remainingToday)), h('p', { class: 'small' }, tl('送る持ち物:')), kit, h('p', { class: 'small muted' }, tl('出発の前に、先輩冒険者に会っておくと安心です。')), h('p', { class: 'small muted sway-note' }, SWAY_NOTE()), h('div', { class: 'row-gap' }, go, cancel));
    };
    // 先輩冒険者の助言: AI は呼ばない（費用なし・すぐ返る・何回でも・ログインもいらない）。準備の中身と、募集要項に公開されていることだけを見て、
    // 危ういところと考え方を問いかける（答えは教えない）。
    // 広い画面（資料の欄が横に出ているとき）は、資料の欄の「先輩の助言」タブに出し、準備のフォームを隠さない。狭い画面は、上のパネルに出す（折りたためる）
    const sideBySide = () => window.matchMedia('(min-width: 901px)').matches;
    const trialTitle = h('span', {}, tl('先輩冒険者'));
    const trialTitle2 = h('span', {}, tl('先輩冒険者'));
    const coachTask = coachTaskOf(season.task, catalog, MP_BUDGET_PER_CASE);
    let lastVerdict = null;
    trialBtn.onclick = () => {
        trialTab.hidden = false;
        if (sideBySide()) {
            hideDock();
            setRef('trial');
        }
        else
            showDockOpt({ collapsible: true }, trialTitle, trialEl);
        lastVerdict = coach(b, coachTask);
        trialEl.replaceChildren(...(valid ? [] : [h('p', { class: 'errors small' }, tl('先に、直すところがあります（荷物の重さの横の ⚠ を押すと一覧が出ます）。'))]), ...[coachView(lastVerdict), deepBox()].filter((x) => !!x));
    };
    // 詳しいアドバイス（AI）: 心得・巻物・お供の心得の中身を読んで、場面ごとに備えがあるかを返す。1日の回数に上限がある
    const perDay = season.limits.coachReviewsPerDay ?? 0;
    const deepBox = () => {
        if (demoMode || !perDay)
            return null;
        const out = h('div', { class: 'coach-deep', 'aria-live': 'polite' });
        const left = me?.coachReviewsLeft ?? 0;
        const label = (n) => tl('詳しいアドバイスをもらう（今日あと{0}回）', n);
        const btn = h('button', { class: 'btn btn-deep' }, label(left));
        const ready = !!me && me.entered;
        btn.disabled = !ready || !valid || left <= 0;
        if (!ready)
            btn.title = tl('ログインしてエントリーすると使えます');
        btn.onclick = async () => {
            btn.disabled = true;
            out.replaceChildren(senpaiBubble(h('p', { class: 'senpai-wait' }, tl('どれ、心得と巻物を読ませてもらう。少し待ってろ。'))));
            try {
                const r = await coachReview(buildToYaml(b));
                if (me)
                    me.coachReviewsLeft = r.left;
                btn.textContent = label(r.left);
                out.replaceChildren(deepView(r.review));
                btn.disabled = r.left <= 0;
            }
            catch (e) {
                out.replaceChildren(h('p', { class: 'errors small' }, e.message));
                btn.disabled = false;
            }
        };
        return h('div', { class: 'coach-deep-box' }, btn, out);
    };
    // --- 左: 作戦メモ（募集要項を見ながら準備できるように）---
    const t = season.task;
    const taskCol = h('div', { class: 'lib-pane' }, brief ? library(brief, t.references ?? []) : h('p', { class: 'small' }, t.description), t.publicSamples.length ? h('details', {}, h('summary', {}, tl('戦場の様子の例')), ...t.publicSamples.map((x) => h('div', { class: 'sample small' }, h('p', {}, x.body), h('div', { class: 'muted' }, tl(`頼れる冒険者の行動: {0}`, Object.values(x.expected)[0]))))) : null, season.provider === 'mock' ? h('p', { class: 'notice small' }, MOCK_NOTE()) : null);
    const panelTabs = h('div', { class: 'tabs panel-tabs', role: 'tablist' }, h('button', { class: 'tab on', 'data-p': 'build', onclick: () => setPanel('build') }, tl('準備')), h('button', { class: 'tab', 'data-p': 'task', onclick: () => setPanel('task') }, tl('討伐依頼書・資料室')));
    const page = h('div', { class: 'submit-page' });
    const setPanel = (v) => {
        page.classList.toggle('show-task', v === 'task');
        panelTabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.p === v));
    };
    // 左: 討伐依頼書（先遣隊の報告）と資料室を、タブで切り替える。フォームをスクロールしても、いつも横に見えている
    const refPanes = {
        report: brief ? questCard(brief, t.season) : h('p', { class: 'small' }, t.description),
        library: taskCol,
        trial: h('div', { class: 'trial-pane' }, h('h3', {}, trialTitle2)),
    };
    const refBody = h('div', { class: 'ref-scroll' });
    const refTabs = h('div', { class: 'tabs ref-tabs', role: 'tablist' }, ...[['report', tl('討伐依頼書')], ['library', tl('資料室')], ['trial', tl('先輩冒険者')]].map(([k, label]) => h('button', { class: 'tab', 'data-k': k, onclick: () => setRef(k), hidden: k === 'trial' }, label)));
    const trialTab = refTabs.querySelector('[data-k=trial]'); // 先輩に見てもらうまでは出さない
    const setRef = (k) => {
        // 先輩の助言は1つなので、資料の欄で見るときは上のパネルから移す
        if (k === 'trial') {
            if (dockBody.contains(trialEl))
                hideDock();
            refPanes.trial.append(trialEl);
        }
        refBody.replaceChildren(refPanes[k]);
        page.classList.toggle('on-library', k === 'library');
        refBody.scrollTop = 0;
        refTabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.k === k));
    };
    const refCol = h('aside', { class: 'ref-col' }, refTabs, refBody);
    // 資料室を2列で読むときは、資料の欄を広げる（広い画面だけ。CSS で切り替える）
    taskCol.addEventListener('libcols', (e) => page.classList.toggle('wide-ref', !!e.detail));
    // 上: 出発の準備バー（見た目・荷物の重さ・試走・送り出し）
    const meterBtn = h('button', { class: 'dock-meter', 'aria-describedby': 'meter-tip', onclick: () => showDock(tl('荷物の内訳'), kindSum, breakdown) }, h('span', { class: 'dock-label small' }, tl('荷物の重さ')), h('div', { class: 'meter' }, meterFill, meterText), meterTip);
    const dock = h('div', { class: 'dock' }, h('div', { class: 'dock-bar' }, miniPreview, h('div', { class: 'dock-who' }, dockName, dockMe), meterBtn, dockErr, h('div', { class: 'dock-actions' }, trialBtn, submitBtn)), dockPanel);
    root.replaceChildren(...nodes(dock, panelTabs, page));
    page.replaceChildren(...nodes(refCol, h('section', { class: 'editor-col' }, h('div', { class: 'row-between' }, h('h2', {}, tl('冒険者の準備')), armButton('reset', tl('はじめからやり直す'), tl('もう一度押すとテンプレートに戻します'), () => { b = parseBuild(BUILD_TEMPLATE, catalog).build; renderForm(); refresh(); syncLook(); toast(tl('テンプレートに戻しました')); })), h('p', { class: 'small muted' }, tl('心得・道具・巻物・結界・お供を準備して、冒険に出発します。左の討伐依頼書と資料室を見比べながら、何を持たせるかを決めてください。入力は自動で保存されます。')), season.seasonOver && !demoMode ? h('p', { class: 'notice small', role: 'status' }, overNote(season)) : null, // 受付終了のあいだ（出発ボタンも押せない）。準備の見出しの下に出す
    form, h('section', { class: 'card sent-card' }, accountEl, subsEl))));
    setRef('report');
    setPanel('build');
    renderForm();
    syncLook();
    renderAccount();
    refresh();
    refreshSubs();
}
// 討伐依頼書: 今シーズンのボスと、戦場で起きること（ここではじめて出す）
function questCard(b, season) {
    const sceneColor = { breath: '#ff7a3a', opening: '#ffe27a', fog: '#c8d0e0', spell: '#ff4fa0', ougi: '#ffd166', rush: '#ff8a5a', summon: '#9fe8ff', memory: '#d9b77a', illusion: '#b57bff', ally: '#7bed9f', chain: '#ffe9a0' };
    return h('section', { class: 'card quest' }, h('p', { class: 'eyebrow' }, tl(`{0}　討伐依頼書`, season)), h('h2', { class: 'quest-title' }, tl(`討伐対象：{0}`, b.boss?.name ?? tl('ボス'))), b.boss ? h('p', {}, b.boss.intro) : null, h('h3', {}, tl('先遣隊の報告（戦場で起きること）')), b.reportIntro ? h('p', { class: 'small' }, b.reportIntro) : null, h('div', { class: 'reports' }, ...(b.reports ?? []).map((r) => h('div', { class: 'report', style: { borderLeftColor: sceneColor[r.scene] ?? '#9aa0c8' } }, h('div', { class: 'report-head' }, h('b', {}, r.name), h('span', { class: 'small muted' }, r.by)), h('p', {}, tl(`「{0}」`, r.report))))), h('p', { class: 'small muted' }, b.overlap), h('p', { class: 'small' }, tl('報告のひとつひとつについて、冒険者が何を知っていて、何を持っていれば正しく動けそうかを考えてみましょう。手がかりは、資料室にあります。')));
}
// 送り出したあと: 戦い（採点）が終わるまで、進み具合を見せて画面を離れさせない。
// 終わったら、討伐（自分の冒険者が出る）と講評へのボタンを出す。終わったあとは、Esc・背景のクリック・閉じるボタン・画面の移動で閉じる
function battleWait(id, name, onDone) {
    const bar = h('div', { class: 'wait-fill' });
    const label = h('p', { class: 'wait-label' }, tl('出発の準備をしています…'));
    const actions = h('div', { class: 'row-gap wait-actions' });
    const note = h('p', { class: 'small muted' }, tl('本物のAIが、ボスの仕掛けにひとつずつ立ち向かっています。終わるまで数分かかります。この画面のままお待ちください。'));
    // 道のりの飾り（冒険者 → ボス）。ボタンではないので、読み上げとクリックの対象から外す
    const box = h('div', { class: 'wait-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': tl('冒険者が戦っています') }, h('p', { class: 'eyebrow' }, tl('冒険に出発しました')), h('h2', {}, tl(`「{0}」が戦場へ向かっています`, name)), h('div', { class: 'wait-scene', 'aria-hidden': 'true' }, h('span', { class: 'wait-hero' }, '🧙'), h('span', { class: 'wait-road' }), h('span', { class: 'wait-boss' }, '⚔')), h('div', { class: 'wait-bar' }, bar), label, note, actions);
    const overlay = h('div', { class: 'wait-overlay' }, box);
    document.body.append(overlay);
    document.body.dataset.locked = '1';
    const unload = (e) => { e.preventDefault(); };
    window.addEventListener('beforeunload', unload);
    // 戦いが終わるまでは閉じない（画面も移らない）。終わったら閉じられるようにする
    let closable = false;
    const close = () => {
        overlay.remove();
        window.removeEventListener('hashchange', close);
        document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (closable && e.key === 'Escape')
        close(); };
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('click', (e) => { if (closable && e.target === overlay)
        close(); });
    const finish = () => {
        delete document.body.dataset.locked;
        window.removeEventListener('beforeunload', unload);
        closable = true;
        window.addEventListener('hashchange', close); // 画面を移ったら閉じる
        box.prepend(h('button', { class: 'wait-close', type: 'button', 'aria-label': tl('閉じる'), title: tl('閉じる'), onclick: close }, '×'));
    };
    const tick = async () => {
        const { items } = await mySubmissions().catch(() => ({ items: [] }));
        const s = items.find((x) => x.id === id);
        if (!s || s.status === 'queued') {
            label.textContent = tl('ほかの冒険者の戦いが終わるのを待っています（順番待ち）…');
            bar.style.width = '3%';
        }
        else if (s.status === 'grading') {
            const p = Math.round(s.progress * 100);
            bar.style.width = `${Math.max(3, p)}%`;
            label.textContent = tl(`戦闘中… {0}%（ボスの仕掛けに、ひとつずつ対処しています）`, p);
        }
        else if (s.status === 'done') {
            bar.style.width = '100%';
            bar.classList.add('done');
            label.replaceChildren(h('b', {}, tl('戦いが終わりました！')), tl(`　戦果 {0}`, s.accuracy));
            finish();
            onDone();
            note.textContent = tl('講評では、何が良くて何を直せばいいかが分かります。討伐では、あなたの冒険者が「あなた」の印つきで登場します。');
            const watch = h('a', { class: 'btn btn-primary', href: '#/arena/me', onclick: close }, tl('討伐を見る（あなたの冒険者の活躍）'));
            actions.replaceChildren(watch, h('a', { class: 'btn', href: `#/build/${id}`, onclick: close }, tl('ギルドマスターの講評')), h('button', { class: 'btn', onclick: close }, tl('準備画面に戻る')));
            watch.focus();
            return;
        }
        else {
            label.textContent = tl(`戦いの途中で問題が起きました: {0}`, s.error ?? '');
            finish();
            onDone();
            actions.replaceChildren(h('button', { class: 'btn', onclick: close }, tl('閉じる')));
            return;
        }
        setTimeout(tick, 1500);
    };
    tick();
}
// ブラウザのダイアログは使わず、2回押しで確定する。
// 1回目を押すと、ボタンの文言が「もう一度押すと…（あと○秒）」に変わり、受付時間（ARM_MS）のあいだに2回目を押すと確定する。
// 受付時間は押すたびに測り直す（以前は、前の受付時間のタイマーが残っていて、続けて押したときに2回目が効かないことがあった）。
// フォームを作り直してボタンが新しくなっても、受付中の状態と文言を引き継ぐ
const ARM_MS = 5000;
const arms = {};
const armText = (a) => tl('{0}（あと{1}秒）', a.armedLabel, Math.max(1, Math.ceil((a.until - Date.now()) / 1000)));
function disarm(k) {
    const a = arms[k];
    if (!a)
        return;
    clearInterval(a.timer);
    if (a.btn) {
        a.btn.textContent = a.label;
        a.btn.classList.remove('armed');
        a.btn.removeAttribute('aria-live');
    }
    delete arms[k];
}
function armButton(k, label, armedLabel, onConfirm) {
    const btn = h('button', { class: 'btn btn-small', 'data-arm': k }, label);
    const a0 = arms[k];
    if (a0) {
        a0.btn = btn;
        btn.textContent = armText(a0);
        btn.classList.add('armed');
    }
    btn.onclick = () => {
        if (arms[k] && Date.now() < arms[k].until) {
            disarm(k);
            onConfirm();
            return;
        }
        disarm(k);
        const a = { until: Date.now() + ARM_MS, timer: 0, btn, label, armedLabel };
        arms[k] = a;
        btn.classList.add('armed');
        btn.setAttribute('aria-live', 'polite');
        btn.textContent = armText(a);
        a.timer = setInterval(() => {
            if (Date.now() >= a.until) {
                if (arms[k] === a)
                    disarm(k);
                return;
            }
            if (a.btn?.isConnected)
                a.btn.textContent = armText(a);
        }, 250);
    };
    return btn;
}
// 先輩冒険者の吹き出し（顔は最初の1回だけ。続きは吹き出しだけを重ねる）
function senpaiBubble(...body) {
    return h('div', { class: 'senpai-bubble senpai-bubble-cont' }, ...body.filter((x) => x !== null));
}
// 詳しいアドバイスの結果: 先輩のひとことと、場面ごとの備え（書いてある／あいまい／見当たらない）、道具・巻物・お供をいつ使うかが伝わるか
function deepView(r) {
    const cov = { ok: ['✓', 'coach-good', tl('備えあり')], partial: ['？', 'coach-tip', tl('あいまい')], missing: ['！', 'coach-warn', tl('見当たらない')] };
    const cl = { clear: ['✓', 'coach-good', tl('いつ使うか伝わる')], unclear: ['？', 'coach-tip', tl('いつ使うかがあいまい')], none: ['・', 'coach-none', tl('持っていない')] };
    const [n1, n2] = [COACH_PARTS.tools(), COACH_PARTS.skills()];
    const partName = { tools: tl('{0}（{1}）', ...n1), skills: tl('{0}（{1}）', ...n2), companion: tl('{0}（{1}）', ...COACH_PARTS.companion()) };
    const li = (m, title, note) => h('li', { class: m[1] }, h('b', { class: 'coach-mark', 'aria-hidden': 'true' }, m[0]), h('div', {}, h('div', { class: 'coach-part' }, title, h('span', { class: 'coach-tag' }, m[2])), note ? h('div', {}, note) : null));
    return h('div', { class: 'coach-deep-result' }, r.summary || r.tips.length ? senpaiBubble(r.summary ? h('p', {}, r.summary) : null, ...r.tips.map((x) => h('p', { class: 'senpai-tip' }, x))) : null, h('h4', { class: 'coach-h' }, tl('場面ごとの備え')), h('ul', { class: 'coach-list' }, ...r.scenes.map((s) => li(cov[s.coverage], s.name, s.note))), h('h4', { class: 'coach-h' }, tl('いつ使うか')), h('ul', { class: 'coach-list' }, ...r.usage.map((u) => li(cl[u.clarity], partName[u.part], u.note))));
}
// 先輩冒険者の助言: 侍の先輩が吹き出しで語る。ひとこと（出発してよし／あと一歩／まだ早い）と、仕組みごとの指摘（気になるところから）
function coachView(r) {
    const mark = { warn: '！', tip: '？', good: '✓' };
    const stamp = { ready: tl('出発してよし'), almost: tl('あと一歩'), notyet: tl('まだ早い') }[r.verdict];
    return h('div', { class: `coach coach-${r.verdict}` }, h('div', { class: 'senpai-says' }, h('div', { class: 'senpai-face' }, senpaiPortrait('senpai-canvas'), h('span', {}, senpaiName())), h('div', { class: 'senpai-bubble' }, h('span', { class: 'senpai-stamp' }, stamp), h('p', { class: 'coach-say' }, r.say))), h('ul', { class: 'coach-list' }, ...r.items.map((it) => {
        const [name, ai] = COACH_PARTS[it.part]();
        return h('li', { class: `coach-${it.level}` }, h('b', { class: 'coach-mark', 'aria-hidden': 'true' }, mark[it.level]), h('div', {}, h('div', { class: 'coach-part' }, tl('{0}（{1}）', name, ai)), h('div', {}, it.text)));
    })));
}
//# sourceMappingURL=submit.js.map