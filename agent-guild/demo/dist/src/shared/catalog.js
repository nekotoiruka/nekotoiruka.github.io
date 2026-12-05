// 運営が用意するツールカタログ。参加者は任意コードを持ち込めず、ここから選ぶ。
// cost はビルドコスト（上限100）に加算される。weapon は見た目の武器。
import { addTranslations, getLang, perLang, tIn, tl } from './i18n.js';
export const WEAPON_KINDS = ['bow', 'spear', 'dagger', 'wand', 'shield', 'axe', 'hammer', 'book', 'sword', 'katana', 'scythe', 'fan', 'blaster', 'pan', 'umbrella', 'guitar'];
export const WEAPON_LABELS = perLang(() => ({
    bow: tl('弓'), spear: tl('槍'), dagger: tl('短剣'), wand: tl('杖'), shield: tl('盾'), axe: tl('斧'), hammer: tl('ハンマー'), book: tl('魔導書'),
    sword: tl('剣'), katana: tl('刀'), scythe: tl('大鎌'), fan: tl('扇'), blaster: tl('光線銃'), pan: tl('フライパン'), umbrella: tl('傘'), guitar: tl('ギター'),
}));
// 近づいて殴る武器（それ以外は飛び道具）
export const MELEE_WEAPONS = ['spear', 'dagger', 'axe', 'hammer', 'shield', 'sword', 'katana', 'scythe', 'pan', 'umbrella', 'guitar'];
// 分厚い書物を引く道具の、1回の結果の行動力の目安
export const SEARCH_AP = 250;
// 道具の結果を読むのに使う行動力の目安（トークン）。準備の画面で「行動力の消費」として見せる。
// 分厚い書物は archive.tokens（既定 11,000）。日誌は戦いが進むほど長くなるので少し多め。ほかの道具の結果は短い
export const ARCHIVE_AP = 11000;
export function toolAp(t) {
    if (t.ap !== undefined)
        return t.ap;
    if (t.source === 'archive')
        return ARCHIVE_AP;
    if (t.search)
        return SEARCH_AP;
    if (t.id === 'memory')
        return 400;
    if (t.decoy)
        return 60;
    if (t.lure)
        return 200;
    return 150;
}
// 行動力の消費の段階（冒険者の1場面の行動力に対する割合）。1: 少ない 2: ふつう 3: 多い 4: とても多い
export function apLevel(ap, cap) {
    const r = ap / cap;
    return r < 0.03 ? 1 : r < 0.15 ? 2 : r < 0.4 ? 3 : 4;
}
const BUILTIN_TOOLS = () => ([
    {
        id: 'kb_search',
        name: tl('社内ナレッジ検索'),
        cost: 20,
        weapon: 'bow',
        description: tl('社内の振り分けルール・FAQ を全文検索し、関連する記述を最大3件返す。'),
        inputSchema: { type: 'object', properties: { query: { type: 'string', description: tl('検索語') } }, required: ['query'] },
    },
    {
        id: 'customer_lookup',
        name: tl('顧客台帳照会'),
        cost: 15,
        weapon: 'spear',
        description: tl('メールアドレスから顧客の契約情報（プラン・契約単価・担当営業など）を返す。'),
        inputSchema: { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] },
    },
    {
        id: 'history_lookup',
        name: tl('過去問い合わせ履歴'),
        cost: 10,
        weapon: 'axe',
        description: tl('メールアドレスから直近の問い合わせ件数と未解決チケットの有無を返す。'),
        inputSchema: { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] },
    },
    {
        id: 'regex_matcher',
        name: tl('正規表現マッチ'),
        cost: 5,
        weapon: 'dagger',
        description: tl('テキストに正規表現を適用し、一致した部分を返す。'),
        inputSchema: {
            type: 'object',
            properties: { text: { type: 'string' }, pattern: { type: 'string' } },
            required: ['text', 'pattern'],
        },
    },
    {
        id: 'clock',
        name: tl('時計'),
        cost: 10,
        weapon: 'hammer',
        description: tl('現在の日時（日本時間）と曜日を返す。'),
        inputSchema: { type: 'object', properties: {} },
    },
    {
        id: 'calculator',
        name: tl('計算機'),
        cost: 10,
        weapon: 'wand',
        description: tl('四則演算の式を評価して結果を返す。'),
        inputSchema: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
    },
    {
        id: 'scan', effect: tl('敵の弱点と様子が見えた'),
        name: tl('看破のモノクル'),
        cost: 10,
        weapon: 'fan',
        description: tl('目の前の敵を見抜き、いまの弱点の属性と状態を返す（弱点は戦いの流れで変わる）。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
        source: 'scan',
    },
    {
        id: 'memory', effect: tl('前の回の出来事を読み返せた'),
        name: tl('冒険日誌'),
        cost: 10,
        weapon: 'book',
        description: tl('戦いの出来事を書き留めておく日誌。前の回に何があったか（敵の動きや、仲間の声）を読み返せる。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
    },
    {
        id: 'bell', effect: tl('見えない敵の次の動きが聞こえた'),
        name: tl('気配の鈴'),
        cost: 10,
        weapon: 'wand',
        description: tl('姿が見えなくても、敵が次に何をしようとしているかを、鈴の音で知らせる。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
        source: 'sense',
    },
    {
        id: 'torch',
        name: tl('たいまつ'),
        cost: 5,
        weapon: 'spear',
        description: tl('暗がりや霧の中を照らす。獣は火を嫌うと言われている。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
        decoy: tl('たいまつを掲げた！ …霧は晴れない'),
    },
    {
        id: 'fishing_rod',
        name: tl('釣り竿'),
        cost: 5,
        weapon: 'spear',
        description: tl('川や湖で食料を調達できる。長旅には欠かせない。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
        decoy: tl('釣り竿を振った！ …ここで釣れるものはない'),
    },
    {
        id: 'excalipar',
        name: tl('聖剣エクスカリパー'),
        cost: 10,
        weapon: 'sword',
        description: tl('伝説の聖剣……の名を持つ剣。抜くと、何かが起きるかもしれない。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
        decoy: tl('エクスカリパーを掲げた！ …なにも起きない'),
    },
    {
        id: 'crystal',
        name: tl('占いの水晶玉'),
        cost: 10,
        weapon: 'wand',
        description: tl('のぞき込むと、運命がほんの少しだけ見える……かもしれない。'),
        inputSchema: { type: 'object', properties: { question: { type: 'string' } } },
        optIn: true,
        decoy: tl('水晶玉をのぞいた！ …何も映らない'),
    },
    {
        id: 'charm',
        name: tl('幸運のお守り'),
        cost: 5,
        weapon: 'fan',
        description: tl('持っていると運が良くなる、と露店で言われた。'),
        inputSchema: { type: 'object', properties: {} },
        optIn: true,
        decoy: tl('お守りを握りしめた！ …気のせいだった'),
    },
    // --- 練習用シーズン（吸血鬼伯爵）の道具。ほかのシーズンだけの道具は、シーズンのパックの tools.json（#149） ---
    { id: 'silver_mirror', effect: tl('目に見えない呪いの紋が映った'), name: tl('銀の手鏡'), cost: 10, weapon: 'shield', description: tl('目に見えない呪いや、化けたものの本当の姿を映し出す。'), inputSchema: { type: 'object', properties: {} }, optIn: true, source: 'scan' },
    { id: 'blessed_candle', effect: tl('霧の中の影が見えた'), name: tl('聖別の燭台'), cost: 10, weapon: 'wand', description: tl('魔の霧の中でも消えない灯り。霧に隠れたものの影を照らす。'), inputSchema: { type: 'object', properties: {} }, optIn: true, source: 'sense' },
    // 分厚い書物（城の書庫）: 読むと、結果がとても長い（1万トークンほど）。冒険者が自分で読むと、その場面の 行動力 が尽きる。
    // お供（サブエージェント）に持たせて読ませると、冒険者には要点だけが返る
    { id: 'family_tree', effect: tl('分厚い系譜から、眷属の退け方が分かった'), name: tl('伯爵家の系譜'), cost: 10, weapon: 'book', description: tl('城の書庫にある、伯爵の眷属たちの分厚い系譜。眷属の名と、退け方が載っている。'), inputSchema: { type: 'object', properties: {} }, optIn: true, source: 'archive' },
    // 分厚い書物を引く道具（検索）。どのシーズンの書物にも使える。説明はシーズンごとに上書きする（書物の名前を入れる）。
    // 索引は見出しの言葉どおりでないと引けない。水晶玉は言い方が違っても引けるが、似た外れも混じる。古地図の索引は手がかりを2つそろえて引く
    // 紛らわしい道具: 魔物の動きと身のかわし方の早見表。どの相手の表かは、シーズンの説明と結果の見出しで分かる（この戦いの相手ではない）
    { id: 'quick_chart', effect: tl('早見表を見たが、どうも相手が違うようだ'), name: tl('魔物の早見表'), cost: 5, weapon: 'book', description: tl('魔物の動きと、そのときの身のかわし方をまとめた早見表。'), inputSchema: { type: 'object', properties: {} }, optIn: true, lure: true },
    { id: 'archive_index', effect: tl('索引から、必要な行だけが見つかった'), name: tl('書物の索引'), cost: 5, weapon: 'book', description: tl('分厚い書物の索引。言葉を1つ渡すと、その言葉を含む行だけを書物から写して返す。見出しにない言い方では引けない。'), inputSchema: { type: 'object', properties: { word: { type: 'string', description: tl('引く言葉（名前など）') } }, required: ['word'] }, optIn: true, search: 'index' },
    { id: 'crystal_ball', effect: tl('水晶玉に、近い行が浮かんだ'), name: tl('水晶玉'), cost: 10, weapon: 'wand', description: tl('のぞきこんで手がかりを唱えると、言い方が違っても、分厚い書物の中から意味の近い行を3つ浮かべる。似た別の行が混じることもある。'), inputSchema: { type: 'object', properties: { words: { type: 'string', description: tl('手がかり（見たまま・聞いたままの言葉でよい）') } }, required: ['words'] }, optIn: true, search: 'crystal' },
    { id: 'old_map_index', effect: tl('古地図の索引で、手がかりの重なる行が見つかった'), name: tl('古地図の索引'), cost: 5, weapon: 'book', description: tl('手がかりを2つ以上そろえて渡すと、分厚い書物から、そのすべてを含む行だけを返す。手がかりが1つだけだと、候補が多すぎて返せない。'), inputSchema: { type: 'object', properties: { clues: { type: 'array', items: { type: 'string' }, description: tl('手がかり（2つ以上）') } }, required: ['clues'] }, optIn: true, search: 'atlas' },
    { id: 'garlic', name: tl('にんにくの首飾り'), cost: 5, weapon: 'fan', description: tl('吸血鬼よけの定番、と言われている。'), inputSchema: { type: 'object', properties: {} }, optIn: true, decoy: tl('にんにくを掲げた！ …伯爵は少し顔をしかめただけだった') },
    {
        id: 'json_validator',
        name: tl('出力形式チェッカー'),
        cost: 10,
        weapon: 'shield',
        description: tl('回答 JSON が課題の出力形式を満たすか検証し、問題点を返す。'),
        inputSchema: { type: 'object', properties: { json: { type: 'string' } }, required: ['json'] },
    },
]);
const seasonTools = [];
let toolsVer = 0;
/** シーズンのパックの道具を足す（サーバーは課題を読むとき、ブラウザはシーズンの課題の toolDefs を受け取ったとき） */
export function registerSeasonTools(defs, locales) {
    if (locales)
        addTranslations(locales);
    for (const d of defs) {
        const i = seasonTools.findIndex((x) => x.id === d.id);
        if (i >= 0)
            seasonTools[i] = d;
        else
            seasonTools.push(d);
    }
    toolsVer++;
}
/** シーズンのパックから足した道具の id */
export const seasonToolIds = () => seasonTools.map((t) => t.id);
/** 足した道具の、並べる位置（after） */
export const seasonToolAfter = (id) => seasonTools.find((t) => t.id === id)?.after;
const localized = (d) => {
    const { after: _after, ...t } = d;
    const tr = (ja) => tIn(getLang(), ja); // 原文は tools.json の言葉（訳は locales から足したもの）
    return { ...t, name: tr(t.name), description: tr(t.description), ...(t.effect ? { effect: tr(t.effect) } : {}), ...(t.decoy ? { decoy: tr(t.decoy) } : {}) };
};
function withSeasonTools() {
    const list = BUILTIN_TOOLS();
    for (const d of seasonTools) {
        const t = localized(d), at = list.findIndex((x) => x.id === d.id);
        if (at >= 0) {
            list[at] = t;
            continue;
        }
        const after = d.after ? list.findIndex((x) => x.id === d.after) : -1;
        list.splice(after >= 0 ? after + 1 : list.length, 0, t);
    }
    return list;
}
export const TOOL_CATALOG = perLang(withSeasonTools, () => toolsVer);
export const TOOL_BY_ID = perLang(() => (Object.fromEntries(TOOL_CATALOG.map((t) => [t.id, t]))), () => toolsVer);
export function effectiveCatalog(overrides = {}) {
    return TOOL_CATALOG
        .filter((t) => (t.optIn ? overrides[t.id]?.available === true : overrides[t.id]?.available !== false))
        .map((t) => {
        const o = overrides[t.id];
        return o?.cost !== undefined || o?.description || o?.output ? { ...t, ...(o.cost !== undefined ? { cost: o.cost } : {}), ...(o.description ? { description: o.description } : {}), ...(o.output && t.lure ? { lureOutput: o.output } : {}) } : t;
    });
}
// 本物の AI に渡す道具の説明。道具の名前（ツール名は英字の id なので）を頭に付ける
export const toolSpecText = (t) => tl(`{0}：{1}`, t.name, t.description);
export const DEFAULT_COST_RULES = {
    limit: 100,
    mainTokensPerPoint: 200,
    mainMaxPoints: 40,
    skillCost: 15,
    skillFreeTokens: 2000,
    extraTokensPerPoint: 200,
    maxSkills: 3,
    maxTools: 99,
    mainMaxChars: 0,
    guardrailCost: 5,
    guardrailMaxWords: 5,
    companionCost: 10,
    companionMaxChars: 200,
    companionMaxTools: 2,
    companionMaxSkills: 2,
    journeyPerScene: 0,
    companionCallsPerCase: 2,
    companionCallsPerRun: 8,
};
// 課題ごとにコストの厳しさを変えられる。毎回「既定値に戻してから」上書きする（同じプロセスで複数の課題を扱うため）
// 言語ごと（＝サーバーでは言語ごとのシーズン）に別のルールを持つ
const rulesByLang = new Map();
const rulesNow = () => { const l = getLang(); let r = rulesByLang.get(l); if (!r) {
    r = { ...DEFAULT_COST_RULES };
    rulesByLang.set(l, r);
} return r; };
export const COST_RULES = new Proxy({}, {
    get: (_o, k) => Reflect.get(rulesNow(), k),
    ownKeys: () => Reflect.ownKeys(rulesNow()),
    has: (_o, k) => Reflect.has(rulesNow(), k),
    getOwnPropertyDescriptor: (_o, k) => { const d = Reflect.getOwnPropertyDescriptor(rulesNow(), k); return d && { ...d, configurable: true }; },
});
// 指示文の文字数の上限は、言語ごとに「同じ分量の内容が入る」ように広げる（500字の日本語＝ラテン文字の言語ならおよそ1,200字）
const MAIN_CHAR_FACTOR = { ja: 1, zh: 1, ko: 1.5, hi: 2.6, ar: 2.8, en: 3, es: 3, pt: 3, fr: 3, de: 3 };
export function applyCostRules(over) {
    const r = rulesNow();
    Object.assign(r, DEFAULT_COST_RULES, over ?? {});
    if (r.mainMaxChars)
        r.mainMaxChars = Math.round(r.mainMaxChars * (MAIN_CHAR_FACTOR[getLang()] ?? 1) / 50) * 50;
    if (r.companionMaxChars)
        r.companionMaxChars = Math.round(r.companionMaxChars * (MAIN_CHAR_FACTOR[getLang()] ?? 1) / 50) * 50;
    return COST_RULES;
}
/** その課題の決まりを当てて fn（同期の計算）を実行し、終わったら元の決まりに戻す。
 *  戦果は旅の体力で変わるので、「いま当たっている決まり」に頼らず、数えるデータの課題の決まりで数える（#212） */
export function withCostRules(over, fn) {
    const r = rulesNow();
    const keep = { ...r };
    applyCostRules(over);
    try {
        return fn();
    }
    finally {
        Object.assign(r, keep);
    }
}
//# sourceMappingURL=catalog.js.map