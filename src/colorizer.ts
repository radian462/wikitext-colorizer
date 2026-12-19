import { tokenize } from "@wdprlib/parser";
import type { Token, TokenType } from "@wdprlib/parser";

// 疑似テキストを定義
// prettier-ignore
const TEXT_LIKE = new Set<TokenType>([
  // 基本テキスト
  "TEXT",
  "IDENTIFIER",         // 英数字の塊
  "WHITESPACE",         // 空白

  // テキストに混ざる記号
  "PIPE",               // | (テーブルはTABLE_MARKER、リンク/タグ内は別モード)
  "SLASH",              // / ("Thaumiel/Neutralized"的な)
  "STAR",               // * (行頭リストはLIST_BULLET)
  "HASH",               // # (行頭番号はLIST_NUMBER、## は COLOR_MARKER)
  "AT",                 // @
  "AMPERSAND",          // &
  "BACKSLASH",          // \ (行末改行はBACKSLASH_BREAK)
  "QUOTED_STRING",      // "..." (タグ内はinTag)
  "LEFT_DOUBLE_ANGLE",  // <<
  "RIGHT_DOUBLE_ANGLE", // >>
  "BRACKET_CLOSE",      // 単体の ]

  // 装飾構文
  "BOLD_MARKER",        // **
  "ITALIC_MARKER",      // //
  "UNDERLINE_MARKER",   // __
  "STRIKE_MARKER",      // --
  "SUPER_MARKER",       // ^^
  "SUB_MARKER",         // ,,
  "MONO_MARKER",        // {{
  "MONO_CLOSE",         // }}
]);

// prettier-ignore
const INLINE_SCOPES = new Map<TokenType, TokenType>([
  ["LINK_OPEN",      "LINK_CLOSE"],    // [[[ ... ]]]
  ["BRACKET_STAR",   "BRACKET_CLOSE"], // [*URL テキスト]
  ["BRACKET_ANCHOR", "BRACKET_CLOSE"], // [#名前]
]);

// prettier-ignore
const BLOCK_SCOPES = new Map<TokenType, TokenType>([
  ["COMMENT_OPEN",   "COMMENT_CLOSE"],   // [!-- ... --]
  ["RAW_BLOCK_OPEN", "RAW_BLOCK_CLOSE"], // @< ... >@
  ["CODE_OPEN",      "CODE_CLOSE"],      // [[code]]...[[/code]]
]);

const RAW_BLOCKS = new Set([
  "code",
  "html",
  "math",
  "embed",
  "gallery",
  "bibliography",
]);

type MODE = "normal" | "scope" | "raw_block" | "tag";

export class Colorizer {
  private readonly tokens: Token[];
  private readonly color: string;
  private output = "";
  private buf = "";
  private mode: MODE = "normal";

  private scopeEnd: TokenType | null = null;
  private tagIsClose = false;
  private tagDepth = 0;
  private tagName: string | null = null;
  private subName: string | null = null;
  private rawBlockTag: string | null = null;
  private inDefList = false;

  private constructor(text: string, color: string) {
    this.tokens = tokenize(text);
    this.color = color;
  }

  /**
   * Wikitextを破壊せずに染色する。
   *
   * @param text Wikitext
   * @param color 色名または `#` なしの6桁HEX（例: `"blue"`, `"ff5500"`）
   */
  static colorize(text: string, color = "blue"): string {
    return new Colorizer(text, color).run();
  }

  private run(): string {
    for (let i = 0; i < this.tokens.length; i++) {
      const token = this.tokens[i]!;
      if (token.type === "EOF") break;

      switch (this.mode) {
        case "normal": {
          break;
        }

        case "scope": {
          break;
        }

        case "tag": {
          break;
        }

        case "raw_block": {
          break;
        }
      }
    }

    this.flush();
    return this.output;
  }

  /**
   * bufを染色し、outputに流す
   */
  private flush() {
    if (!this.buf) return;

    const core = this.buf.trim();
    if (!core) {
      this.output += this.buf;
      this.buf = "";
      return;
    }

    const start = this.buf.indexOf(core);
    const lead = this.buf.slice(0, start);
    const trail = this.buf.slice(start + core.length);

    this.output += `${lead}##${this.color}|${core}##${trail}`;
    this.buf = "";
  }
}
