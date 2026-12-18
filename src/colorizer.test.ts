import { describe, test, expect } from "bun:test";
import { wtColorize } from "./colorizer";

function dedent(strings: TemplateStringsArray, ...values: unknown[]): string {
  const raw = String.raw(strings, ...values);
  const lines = raw
    .replace(/^\n/, "")
    .replace(/\n[ \t]*$/, "")
    .split("\n");
  const indent = Math.min(
    ...lines.filter((l) => l.trim()).map((l) => l.match(/^[ \t]*/)![0].length),
  );
  return lines.map((l) => l.slice(indent)).join("\n");
}

type TestCase = {
  input: string;
  expected: string;
  color?: string;
};

const CASES = new Map<string, TestCase>([
  // === 基本テキスト ===
  [
    "空文字",
    {
      input: "",
      expected: "",
    },
  ],
  [
    "空白のみは色付けしない",
    {
      input: "   ",
      expected: "   ",
    },
  ],
  [
    "日本語テキスト",
    {
      input: "こんにちは",
      expected: "##blue|こんにちは##",
    },
  ],
  [
    "英数字・ハイフン・スラッシュが1つにまとまる",
    {
      input: "SCP-6718 5370/NULL",
      expected: "##blue|SCP-6718 5370/NULL##",
    },
  ],
  [
    "前後の空白は外に出す",
    {
      input: "  SCP-6718  ",
      expected: "  ##blue|SCP-6718##  ",
    },
  ],
  [
    "色指定引数（色名）",
    {
      color: "red",
      input: "赤文字",
      expected: "##red|赤文字##",
    },
  ],
  [
    "色指定引数（HEXコード）",
    {
      color: "#ff5500",
      input: "カスタム色",
      expected: "##ff5500|カスタム色##",
    },
  ],
  [
    "色指定引数（3桁HEXは6桁に展開される）",
    {
      color: "#f50",
      input: "短縮HEX",
      expected: "##ff5500|短縮HEX##",
    },
  ],
  [
    "色指定引数（複数の先頭#を除去する）",
    {
      color: "##ff5500",
      input: "二重シャープ",
      expected: "##ff5500|二重シャープ##",
    },
  ],
  [
    "複数行は行ごとに色付けされる",
    {
      input: dedent`
        1行目
        2行目

        3行目
      `,
      expected: dedent`
        ##blue|1行目##
        ##blue|2行目##

        ##blue|3行目##
      `,
    },
  ],
  [
    "行末の強制改行（スペース + _）を壊さない",
    {
      input: dedent`
        文章 _
        次の行
      `,
      expected: dedent`
        ##blue|文章## _
        ##blue|次の行##
      `,
    },
  ],

  // === インライン装飾 ===
  [
    "太字・斜体・下線・打消しをまとめて囲む",
    {
      input: "**太字**と//斜体//と__下線__と--打消し--",
      expected: "##blue|**太字**と//斜体//と__下線__と--打消し--##",
    },
  ],
  [
    "本文中の単体パイプ（|）で太字が分断されない",
    {
      input: "**Addendum 5/12/1988 | Interview w/ SCP-4468-A-032**",
      expected: "##blue|**Addendum 5/12/1988 | Interview w/ SCP-4468-A-032**##",
    },
  ],
  [
    "上付き・下付き・等幅をまとめて囲む",
    {
      input: "X^^2^^ H,,2,,O {{code}}",
      expected: "##blue|X^^2^^ H,,2,,O {{code}}##",
    },
  ],

  // === 行頭ブロック構文 ===
  [
    "見出し（+）",
    {
      input: "+ 見出し1",
      expected: "+ ##blue|見出し1##",
    },
  ],
  [
    "見出し（++）",
    {
      input: "++ 見出し2",
      expected: "++ ##blue|見出し2##",
    },
  ],
  [
    "箇条書きリスト（*）",
    {
      input: dedent`
        * 項目1
        * 項目2
      `,
      expected: dedent`
        * ##blue|項目1##
        * ##blue|項目2##
      `,
    },
  ],
  [
    "番号付きリスト（#）",
    {
      input: dedent`
        # 項目1
        # 項目2
      `,
      expected: dedent`
        # ##blue|項目1##
        # ##blue|項目2##
      `,
    },
  ],
  [
    "引用（>）",
    {
      input: "> 引用テキスト",
      expected: "> ##blue|引用テキスト##",
    },
  ],
  [
    "空の引用行",
    {
      input: "> ",
      expected: "> ",
    },
  ],
  [
    "水平線（----）",
    {
      input: dedent`
        上
        ----
        下
      `,
      expected: dedent`
        ##blue|上##
        ----
        ##blue|下##
      `,
    },
  ],
  [
    "テーブル",
    {
      input: dedent`
        ||~ 見出し ||~ 詳細 ||
        || セル1 || セル2 ||
      `,
      expected: dedent`
        ||~ ##blue|見出し## ||~ ##blue|詳細## ||
        || ##blue|セル1## || ##blue|セル2## ||
      `,
    },
  ],
  [
    "区切り（====）を壊さない",
    {
      input: dedent`
        ====
        本文
        ====
      `,
      expected: dedent`
        ====
        ##blue|本文##
        ====
      `,
    },
  ],

  // === SKIP_SCOPES ===
  [
    "コメント [!-- ... --]",
    {
      input: "前 [!-- メモ --] 後",
      expected: "##blue|前## [!-- メモ --] ##blue|後##",
    },
  ],
  [
    "内部リンク [[[...]]]",
    {
      input: "参照: [[[SCP-6718]]] です",
      expected: "##blue|参照:## [[[SCP-6718]]] ##blue|です##",
    },
  ],
  [
    "表示テキスト付き内部リンク [[[page|text]]]",
    {
      input: "[[[scp-6718|SCP-6718]]] の記事",
      expected: "[[[scp-6718|SCP-6718]]] ##blue|の記事##",
    },
  ],
  [
    "別タブ内部リンク [[[*...]]]",
    {
      input: "[[[*SCP-6718]]] を開く",
      expected: "[[[*SCP-6718]]] ##blue|を開く##",
    },
  ],
  [
    "外部リンク [URL テキスト]",
    {
      input: "リンク: [https://example.com こちら] を参照",
      expected: "##blue|リンク:## [https://example.com こちら] ##blue|を参照##",
    },
  ],
  [
    "別タブ外部リンク [*URL テキスト]",
    {
      input: "[*https://example.com 別タブ] で開く",
      expected: "[*https://example.com 別タブ] ##blue|で開く##",
    },
  ],
  [
    "アンカー [#name]",
    {
      input: "[#top] に戻る",
      expected: "[#top] ##blue|に戻る##",
    },
  ],
  [
    "インラインRaw @@ @@",
    {
      input: dedent`
        前 @@ @@ 後
        次の行
      `,
      expected: dedent`
        ##blue|前## @@ @@ ##blue|後##
        ##blue|次の行##
      `,
    },
  ],
  [
    "ブロックRaw @< ... >@",
    {
      input: "前 @<**生テキスト**>@ 後",
      expected: "##blue|前## @<**生テキスト**>@ ##blue|後##",
    },
  ],
  [
    "属性なしコードブロック [[code]]...[[/code]]",
    {
      input: dedent`
        [[code]]
        const x = 1;
        [[/code]]
        本文
      `,
      expected: dedent`
        [[code]]
        const x = 1;
        [[/code]]
        ##blue|本文##
      `,
    },
  ],

  // === tag モード ===
  [
    "div タグの中身は色付けし、タグ自体は素通し",
    {
      input: dedent`
        [[div class="box"]]
        本文
        [[/div]]
      `,
      expected: dedent`
        [[div class="box"]]
        ##blue|本文##
        [[/div]]
      `,
    },
  ],
  [
    "入れ子の div タグ",
    {
      input: dedent`
        [[div class="a"]]
        [[div class="b"]]
        中
        [[/div]]
        [[/div]]
      `,
      expected: dedent`
        [[div class="a"]]
        [[div class="b"]]
        ##blue|中##
        [[/div]]
        [[/div]]
      `,
    },
  ],
  [
    "footnote の中身は色付けされる",
    {
      input: "本文[[footnote]]脚注テキスト[[/footnote]]続き",
      expected:
        "##blue|本文##[[footnote]]##blue|脚注テキスト##[[/footnote]]##blue|続き##",
    },
  ],
  [
    "ユーザータグ [[*user ...]]",
    {
      input: "**著者:** [[*user radian462]]",
      expected: "##blue|**著者:**## [[*user radian462]]",
    },
  ],
  [
    "複数行 include タグは丸ごとスキップ",
    {
      input: dedent`
        [[include :scp-jp:component:test
        |param=値
        ]]
        本文
      `,
      expected: dedent`
        [[include :scp-jp:component:test
        |param=値
        ]]
        ##blue|本文##
      `,
    },
  ],
  [
    "単発 module Rate の後ろもちゃんと色付けされる",
    {
      input: dedent`
        [[module Rate]]
        本文
      `,
      expected: dedent`
        [[module Rate]]
        ##blue|本文##
      `,
    },
  ],

  // === raw_block モード ===
  [
    "[[module CSS]] の中身はスキップし、後ろは色付け",
    {
      input: dedent`
        [[module CSS]]
        body { color: red; }
        [[/module]]
        本文
      `,
      expected: dedent`
        [[module CSS]]
        body { color: red; }
        [[/module]]
        ##blue|本文##
      `,
    },
  ],
  [
    "大文字 [[MODULE CSS]] でもスキップされる",
    {
      input: dedent`
        [[MODULE CSS]]
        .a { display: none; }
        [[/MODULE]]
        本文
      `,
      expected: dedent`
        [[MODULE CSS]]
        .a { display: none; }
        [[/MODULE]]
        ##blue|本文##
      `,
    },
  ],
  [
    "[[html]] の中身はスキップし、後ろは色付け",
    {
      input: dedent`
        [[html]]
        <p>Hello</p>
        [[/html]]
        本文
      `,
      expected: dedent`
        [[html]]
        <p>Hello</p>
        [[/html]]
        ##blue|本文##
      `,
    },
  ],
  [
    '属性付き [[code type="css"]] の中身はスキップ',
    {
      input: dedent`
        [[code type="css"]]
        body { margin: 0; }
        [[/code]]
        本文
      `,
      expected: dedent`
        [[code type="css"]]
        body { margin: 0; }
        [[/code]]
        ##blue|本文##
      `,
    },
  ],
  [
    "raw_block 内に無関係な閉じタグ [[/div]] があっても抜けない",
    {
      input: dedent`
        [[html]]
        [[/div]]
        still raw
        [[/html]]
        本文
      `,
      expected: dedent`
        [[html]]
        [[/div]]
        still raw
        [[/html]]
        ##blue|本文##
      `,
    },
  ],
  [
    "複合ケース（CSS・Rate・見出し・引用・脚注・リンク混在）",
    {
      input: dedent`
        [[module CSS]]
        .box { color: red; }
        [[/module]]
        [[module Rate]]
        ++ 概要
        [[div class="blockquote"]]
        **説明:** [[[SCP-6718]]] は異常です[[footnote]]注釈[[/footnote]]。
        [[/div]]
      `,
      expected: dedent`
        [[module CSS]]
        .box { color: red; }
        [[/module]]
        [[module Rate]]
        ++ ##blue|概要##
        [[div class="blockquote"]]
        ##blue|**説明:**## [[[SCP-6718]]] ##blue|は異常です##[[footnote]]##blue|注釈##[[/footnote]]##blue|。##
        [[/div]]
      `,
    },
  ],

  // === エッジケース・リグレッション ===
  [
    "文中の _・=・[データ削除済] が分断されない",
    {
      input: "対象は [データ削除済] です / a_b = 1",
      expected: "##blue|対象は [データ削除済] です / a_b = 1##",
    },
  ],
  [
    "インライン装飾内の =・_・[1, 2] で分断されない",
    {
      input: dedent`
        **太字 A = B 太字**
        //italic snake_case italic//
        {{const foo_bar = [1, 2];}}
      `,
      expected: dedent`
        ##blue|**太字 A = B 太字**##
        ##blue|//italic snake_case italic//##
        ##blue|{{const foo_bar = [1, 2];}}##
      `,
    },
  ],
  [
    "生URLやWikidot変数内の _・= が壊れない",
    {
      input: dedent`
        https://example.com/foo_bar?a=1&b=2
        {$var_name} %%title_linked%%
      `,
      expected: dedent`
        ##blue|https://example.com/foo_bar?a=1&b=2##
        ##blue|{$var_name} %%title_linked%%##
      `,
    },
  ],
  [
    "閉じていない [ や @@ や [[ で以降の色付けが止まらない",
    {
      input: dedent`
        半開区間 [0, 1) を考える。
        未閉じ @@ テスト
        未閉じ [[ テスト
        次の行
      `,
      expected: dedent`
        ##blue|半開区間 [0, 1) を考える。##
        ##blue|未閉じ @@ テスト##
        ##blue|未閉じ [[ テスト##
        ##blue|次の行##
      `,
    },
  ],
  [
    "既存の色構文 ##color|text## を壊さずスキップする",
    {
      input: "外側 ##red|赤色## 外側2",
      expected: "##blue|外側## ##red|赤色## ##blue|外側2##",
    },
  ],
  [
    "[[math]]・[[embed]]・[[gallery]]・[[bibliography]] の中身はスキップ",
    {
      input: dedent`
        [[math]]
        E = mc^2
        [[/math]]
        [[embed]]
        <iframe src="https://example.com"></iframe>
        [[/embed]]
        [[gallery]]
        : image1.jpg
        [[/gallery]]
        [[bibliography]]
        : label : 文献情報
        [[/bibliography]]
        本文
      `,
      expected: dedent`
        [[math]]
        E = mc^2
        [[/math]]
        [[embed]]
        <iframe src="https://example.com"></iframe>
        [[/embed]]
        [[gallery]]
        : image1.jpg
        [[/gallery]]
        [[bibliography]]
        : label : 文献情報
        [[/bibliography]]
        ##blue|本文##
      `,
    },
  ],
  [
    "目次除外見出し +* / ++* が壊れない",
    {
      input: dedent`
        +* 目次除外1
        ++* 目次除外2
      `,
      expected: dedent`
        +* ##blue|目次除外1##
        ++* ##blue|目次除外2##
      `,
    },
  ],
  [
    "定義リスト : 用語 : 説明文 が壊れない",
    {
      input: ": 用語 : 説明文",
      expected: ": ##blue|用語## : ##blue|説明文##",
    },
  ],
  [
    "スペースなしの行頭 #・+・*・>・= は通常テキストとして色付けされる",
    {
      input: dedent`
        #ハッシュタグ
        +100
        *注釈
        >引用
        =文字
      `,
      expected: dedent`
        ##blue|#ハッシュタグ##
        ##blue|+100##
        ##blue|*注釈##
        ##blue|>引用##
        ##blue|=文字##
      `,
    },
  ],
  [
    "文字入りの @@...@@ は外側から色付けされる",
    {
      input: "テスト @@**非太字**@@ テスト",
      expected: "##blue|テスト @@**非太字**@@ テスト##",
    },
  ],
]);

describe("wtColorize", () => {
  for (const [name, { input, expected, color }] of CASES) {
    test(name, () => {
      expect(wtColorize(input, color)).toBe(expected);
    });
  }
});
