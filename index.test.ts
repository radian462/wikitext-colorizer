import { describe, test, expect } from "bun:test";
import { wtColorize } from "./index";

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
    "複数行は行ごとに色付けされる",
    {
      input: "1行目\n" + "2行目\n" + "\n" + "3行目",
      expected:
        "##blue|1行目##\n" + "##blue|2行目##\n" + "\n" + "##blue|3行目##",
    },
  ],
  [
    "行末の強制改行（スペース + _）を壊さない",
    {
      input: "文章 _\n" + "次の行",
      expected: "##blue|文章## _\n" + "##blue|次の行##",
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
      input: "* 項目1\n" + "* 項目2",
      expected: "* ##blue|項目1##\n" + "* ##blue|項目2##",
    },
  ],
  [
    "番号付きリスト（#）",
    {
      input: "# 項目1\n" + "# 項目2",
      expected: "# ##blue|項目1##\n" + "# ##blue|項目2##",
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
      input: "上\n" + "----\n" + "下",
      expected: "##blue|上##\n" + "----\n" + "##blue|下##",
    },
  ],
  [
    "テーブル",
    {
      input: "||~ 見出し ||~ 詳細 ||\n" + "|| セル1 || セル2 ||",
      expected:
        "||~ ##blue|見出し## ||~ ##blue|詳細## ||\n" +
        "|| ##blue|セル1## || ##blue|セル2## ||",
    },
  ],
  [
    "区切り（====）を壊さない",
    {
      input: "====\n" + "本文\n" + "====",
      expected: "====\n" + "##blue|本文##\n" + "====",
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
      input: "前 @@ @@ 後\n" + "次の行",
      expected: "##blue|前## @@ @@ ##blue|後##\n" + "##blue|次の行##",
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
      input: "[[code]]\n" + "const x = 1;\n" + "[[/code]]\n" + "本文",
      expected:
        "[[code]]\n" + "const x = 1;\n" + "[[/code]]\n" + "##blue|本文##",
    },
  ],

  // === tag モード ===
  [
    "div タグの中身は色付けし、タグ自体は素通し",
    {
      input: '[[div class="box"]]\n' + "本文\n" + "[[/div]]",
      expected: '[[div class="box"]]\n' + "##blue|本文##\n" + "[[/div]]",
    },
  ],
  [
    "入れ子の div タグ",
    {
      input:
        '[[div class="a"]]\n' +
        '[[div class="b"]]\n' +
        "中\n" +
        "[[/div]]\n" +
        "[[/div]]",
      expected:
        '[[div class="a"]]\n' +
        '[[div class="b"]]\n' +
        "##blue|中##\n" +
        "[[/div]]\n" +
        "[[/div]]",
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
      input:
        "[[include :scp-jp:component:test\n" + "|param=値\n" + "]]\n" + "本文",
      expected:
        "[[include :scp-jp:component:test\n" +
        "|param=値\n" +
        "]]\n" +
        "##blue|本文##",
    },
  ],
  [
    "単発 module Rate の後ろもちゃんと色付けされる",
    {
      input: "[[module Rate]]\n" + "本文",
      expected: "[[module Rate]]\n" + "##blue|本文##",
    },
  ],

  // === raw_block モード ===
  [
    "[[module CSS]] の中身はスキップし、後ろは色付け",
    {
      input:
        "[[module CSS]]\n" +
        "body { color: red; }\n" +
        "[[/module]]\n" +
        "本文",
      expected:
        "[[module CSS]]\n" +
        "body { color: red; }\n" +
        "[[/module]]\n" +
        "##blue|本文##",
    },
  ],
  [
    "大文字 [[MODULE CSS]] でもスキップされる",
    {
      input:
        "[[MODULE CSS]]\n" +
        ".a { display: none; }\n" +
        "[[/MODULE]]\n" +
        "本文",
      expected:
        "[[MODULE CSS]]\n" +
        ".a { display: none; }\n" +
        "[[/MODULE]]\n" +
        "##blue|本文##",
    },
  ],
  [
    "[[html]] の中身はスキップし、後ろは色付け",
    {
      input: "[[html]]\n" + "<p>Hello</p>\n" + "[[/html]]\n" + "本文",
      expected:
        "[[html]]\n" + "<p>Hello</p>\n" + "[[/html]]\n" + "##blue|本文##",
    },
  ],
  [
    '属性付き [[code type="css"]] の中身はスキップ',
    {
      input:
        '[[code type="css"]]\n' +
        "body { margin: 0; }\n" +
        "[[/code]]\n" +
        "本文",
      expected:
        '[[code type="css"]]\n' +
        "body { margin: 0; }\n" +
        "[[/code]]\n" +
        "##blue|本文##",
    },
  ],
  [
    "raw_block 内に無関係な閉じタグ [[/div]] があっても抜けない",
    {
      input:
        "[[html]]\n" + "[[/div]]\n" + "still raw\n" + "[[/html]]\n" + "本文",
      expected:
        "[[html]]\n" +
        "[[/div]]\n" +
        "still raw\n" +
        "[[/html]]\n" +
        "##blue|本文##",
    },
  ],
  [
    "複合ケース（CSS・Rate・見出し・引用・脚注・リンク混在）",
    {
      input:
        "[[module CSS]]\n" +
        ".box { color: red; }\n" +
        "[[/module]]\n" +
        "[[module Rate]]\n" +
        "++ 概要\n" +
        '[[div class="blockquote"]]\n' +
        "**説明:** [[[SCP-6718]]] は異常です[[footnote]]注釈[[/footnote]]。\n" +
        "[[/div]]",
      expected:
        "[[module CSS]]\n" +
        ".box { color: red; }\n" +
        "[[/module]]\n" +
        "[[module Rate]]\n" +
        "++ ##blue|概要##\n" +
        '[[div class="blockquote"]]\n' +
        "##blue|**説明:**## [[[SCP-6718]]] ##blue|は異常です##[[footnote]]##blue|注釈##[[/footnote]]##blue|。##\n" +
        "[[/div]]",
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
