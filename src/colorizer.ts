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
        case "normal":
          i = this.processInNormal(token, i);
          break;
        case "scope":
          this.processInScope(token, i);
          break;
        case "tag":
          this.processInTag(token, i);
          break;
        case "raw_block":
          this.processInRawBlock(token, i);
          break;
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

  /**
   * =が区切り線か否かを判定
   */
  private isSeparatorLine(startIdx: number): boolean {
    let count = 0;
    for (let j = startIdx; j < this.tokens.length; j++) {
      const t = this.tokens[j]!;
      if (t.type === "NEWLINE" || t.type === "EOF") break;
      if (t.type !== "EQUALS") return false;
      count++;
    }
    return count >= 4;
  }

  /**
   * 指定した終了トークンが出現する位置を探す。
   *
   * @param startIdx 検索を開始する開始トークンの位置
   * @param endType 探す終了トークンの種別
   * @param sameLine true の場合、改行をまたがずに同一行内のみ検索する
   * @returns 見つかった位置のインデックス（見つからなければ -1）
   */
  private findClosing(
    startIdx: number,
    endType: TokenType,
    sameLine: boolean,
  ): number {
    for (let j = startIdx + 1; j < this.tokens.length; j++) {
      const t = this.tokens[j]!;
      if (t.type === "EOF") return -1;
      if (sameLine && t.type === "NEWLINE") return -1;
      if (t.type === endType) return j;
    }
    return -1;
  }

  /**
   * `[ ... ]` の中身が外部リンクのURL形式（`http://`, `https://`, `/` 始まり）かを判定する。
   *
   * @param openIdx 開始の `[` トークンの位置
   * @param closeIdx 対応する `]` トークンの位置
   * @returns URL形式であれば true
   */
  private isUrlBracket(openIdx: number, closeIdx: number): boolean {
    let inner = "";
    for (let j = openIdx + 1; j < closeIdx; j++) {
      inner += this.tokens[j]!.value;
    }
    return /^(?:https?:\/\/|\/)/i.test(inner);
  }

  private processInNormal(token: Token, i: number): number {
    const prev = this.tokens[i - 1];
    const next = this.tokens[i + 1];

    // 改行の場合は定義リスト判定を解除
    if (token.type === "NEWLINE") {
      this.inDefList = false;
      this.flush();
      this.output += token.value;
      return i;
    }

    // 文中の _ は通常テキスト（行末の「 _」のみ強制改行として素通し）
    if (token.type === "UNDERSCORE") {
      const isLineBreak =
        prev?.type === "WHITESPACE" &&
        (!next || next.type === "NEWLINE" || next.type === "EOF");
      if (isLineBreak) {
        this.flush();
        this.output += token.value;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // = は行頭の「= 」（中央揃え）と「====」（区切り）のみ構文扱い
    if (token.type === "EQUALS") {
      if (token.lineStart && next?.type === "WHITESPACE") {
        this.flush();
        this.output += token.value;
      } else if (token.lineStart && this.isSeparatorLine(i)) {
        this.flush();
        while (this.tokens[i]?.type === "EQUALS") {
          this.output += this.tokens[i]!.value;
          i++;
        }
        i--;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // : は定義リスト（行頭「: 」とその後の「 : 」）のみ構文扱い
    if (token.type === "COLON") {
      if (token.lineStart && next?.type === "WHITESPACE") {
        this.flush();
        this.output += token.value;
        this.inDefList = true;
      } else if (
        this.inDefList &&
        prev?.type === "WHITESPACE" &&
        next?.type === "WHITESPACE"
      ) {
        this.flush();
        this.output += token.value;
        this.inDefList = false;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // 行頭見出し（+ / ++ / +*）は後ろに空白がある場合のみ構文扱い
    if (token.type === "HEADING_MARKER") {
      if (next?.type === "WHITESPACE") {
        this.flush();
        this.output += token.value;
      } else if (
        next?.type === "STAR" &&
        this.tokens[i + 2]?.type === "WHITESPACE"
      ) {
        this.flush();
        this.output += token.value + next.value;
        i++;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // 行頭リスト（* / #）は後ろに空白があるときのみ構文扱い
    if (token.type === "LIST_BULLET" || token.type === "LIST_NUMBER") {
      if (next?.type === "WHITESPACE") {
        this.flush();
        this.output += token.value;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // 行頭引用（>）は後ろが空白・改行・EOF のときのみ
    if (token.type === "BLOCKQUOTE_MARKER") {
      if (
        !next ||
        next.type === "WHITESPACE" ||
        next.type === "NEWLINE" ||
        next.type === "EOF"
      ) {
        this.flush();
        this.output += token.value;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // 既存の色指定 ##color|text## はスキップ
    if (token.type === "COLOR_MARKER") {
      const closeIdx = this.findClosing(i, "COLOR_MARKER", true);
      let hasPipe = false;
      if (closeIdx !== -1) {
        for (let j = i + 1; j < closeIdx; j++) {
          if (this.tokens[j]!.type === "PIPE") {
            hasPipe = true;
            break;
          }
        }
      }
      if (closeIdx !== -1 && hasPipe) {
        this.flush();
        this.output += token.value;
        this.mode = "scope";
        this.scopeEnd = "COLOR_MARKER";
      } else {
        this.flush();
        this.output += token.value;
      }
      return i;
    }

    // [URL text]の構文を外部リンクとしてスキップ（[データ削除済] や未閉じ [ は通常テキスト）
    if (token.type === "BRACKET_OPEN") {
      const closeIdx = this.findClosing(i, "BRACKET_CLOSE", true);
      if (closeIdx !== -1 && this.isUrlBracket(i, closeIdx)) {
        this.flush();
        this.output += token.value;
        this.mode = "scope";
        this.scopeEnd = "BRACKET_CLOSE";
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // @@ ... @@（空白のみはスキップ、文字があれば外側を囲む）
    if (token.type === "RAW_OPEN") {
      const closeIdx = this.findClosing(i, "RAW_OPEN", true);
      if (closeIdx === -1) {
        this.buf += token.value;
        return i;
      }
      let inner = "";
      let hasColorMarker = false;
      for (let j = i + 1; j < closeIdx; j++) {
        const t = this.tokens[j]!;
        inner += t.value;
        if (t.type === "COLOR_MARKER") hasColorMarker = true;
      }
      if (!inner.trim() || hasColorMarker) {
        this.flush();
        this.output += token.value;
        this.mode = "scope";
        this.scopeEnd = "RAW_OPEN";
      } else {
        for (let j = i; j <= closeIdx; j++) {
          this.buf += this.tokens[j]!.value;
        }
        i = closeIdx;
      }
      return i;
    }

    if (TEXT_LIKE.has(token.type)) {
      this.buf += token.value;
      return i;
    }

    // インラインスコープ（同一行に閉じがある場合のみ）
    const inlineEnd = INLINE_SCOPES.get(token.type);
    if (inlineEnd) {
      if (this.findClosing(i, inlineEnd, true) !== -1) {
        this.flush();
        this.output += token.value;
        this.mode = "scope";
        this.scopeEnd = inlineEnd;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // ブロックスコープ（閉じが存在する場合のみ）
    const blockEnd = BLOCK_SCOPES.get(token.type);
    if (blockEnd) {
      if (this.findClosing(i, blockEnd, false) !== -1) {
        this.flush();
        this.output += token.value;
        this.mode = "scope";
        this.scopeEnd = blockEnd;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    // [[ ... ]] タグ（閉じが存在する場合のみ）
    if (token.type === "BLOCK_OPEN" || token.type === "BLOCK_END_OPEN") {
      if (this.findClosing(i, "BLOCK_CLOSE", false) !== -1) {
        this.flush();
        this.output += token.value;
        this.mode = "tag";
        this.tagIsClose = token.type === "BLOCK_END_OPEN";
        this.tagDepth = 1;
        this.tagName = null;
        this.subName = null;
      } else {
        this.buf += token.value;
      }
      return i;
    }

    this.flush();
    this.output += token.value;
    return i;
  }

  private processInScope(token: Token, _i: number): void {
    this.output += token.value;
    if (token.type === this.scopeEnd) {
      this.mode = "normal";
      this.scopeEnd = null;
    }
  }

  private processInTag(token: Token, _i: number): void {
    this.output += token.value;

    if (token.type === "IDENTIFIER") {
      if (!this.tagName) {
        this.tagName = token.value.toLowerCase();
      } else if (!this.subName) {
        this.subName = token.value.toLowerCase();
      }
    }

    if (token.type === "BLOCK_OPEN" || token.type === "BLOCK_END_OPEN") {
      this.tagDepth++;
    } else if (token.type === "BLOCK_CLOSE") {
      this.tagDepth--;
      if (this.tagDepth === 0) {
        if (
          !this.tagIsClose &&
          this.tagName &&
          (RAW_BLOCKS.has(this.tagName) ||
            (this.tagName === "module" && this.subName === "css"))
        ) {
          this.mode = "raw_block";
          this.rawBlockTag = this.tagName;
        } else {
          this.mode = "normal";
        }
        this.tagName = null;
        this.subName = null;
      }
    }
  }

  private processInRawBlock(token: Token, i: number): void {
    this.output += token.value;
    const nextToken = this.tokens[i + 1];

    if (
      token.type === "BLOCK_END_OPEN" &&
      nextToken?.value.toLowerCase() === this.rawBlockTag
    ) {
      this.mode = "tag";
      this.tagIsClose = true;
      this.tagDepth = 1;
      this.tagName = null;
      this.subName = null;
      this.rawBlockTag = null;
    }
  }
}
