# ReportDown Studio

Markdown をベースにした理工系レポート用の言語と、ブラウザーで動く専用エディタです。原稿を編集すると、隣のペインに A4 の組版結果が表示されます。初回は操作を試せる実験レポートが開きます。

## 起動

Node.js 22.12 以降が必要です。Windows の PowerShell では、プロジェクトフォルダーで以下を実行します。`npm.cmd ci` は依存関係が未導入の場合に実行してください。

```powershell
npm.cmd ci
npm.cmd run dev -- --open
```

ターミナルに表示されたローカル URL を Chrome または Edge で開きます。依存関係を導入した後は、原稿とローカルの素材だけで作業できます。

## 編集と出力

1. **新規**から書き始めるか、**開く**で UTF-8 の `.rd` または `.md` ファイルを読み込みます。
2. 原稿上部のツールバーで、図・表・式・参照・改ページを挿入できます。画像を相対パスで指定した場合は、原稿の置かれたフォルダーを **素材フォルダー** から選びます。
3. **原稿を保存**で編集可能な原稿をダウンロードできます。**PDF 出力**で印刷画面を開き、保存先に **PDF に保存** を指定します。

下書きはブラウザー内に自動保存されます。ローカル画像は選択したセッション中に使えます。再度開くときは素材フォルダーを読み込んでください。

原稿のカーソル移動と両ペインのスクロールは、原稿行と組版ブロックを対応させて追従します。プレビューをスクロールしても原稿の選択範囲は保持されます。

File System Access API に対応するブラウザーでは、**開く**で選んだ UTF-8 の原稿を **原稿を保存**で直接更新できます。**別名で保存**（Windows では `Ctrl+Shift+S`）で別のファイルを選べます。原稿を外部で更新した場合は上書きを中止します。API が使えない場合は、ファイルの読み込みとダウンロードに切り替わります。[File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)

## GitHub で原稿を管理

1. [GitHub で Fine-grained personal access token を作成](https://github.com/settings/personal-access-tokens/new)します。**Only select repositories** で原稿用の非公開リポジトリを選び、**Repository permissions → Contents** を **Read and write** に設定します。[GitHub の手順](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token)
2. エディタ上部の **GitHub** を開き、リポジトリ、`reports/実験レポート.rd` のような原稿パス、トークンを入力します。初期の保存先は [hamatakuyaei/reportdown-reports](https://github.com/hamatakuyaei/reportdown-reports) です。
3. **GitHub に保存**で既定ブランチにコミットします。既存の原稿を更新するときは **GitHub から開く**で読み込んでから編集してください。開いた後に別の端末などから更新された場合は、現在の原稿を手元に保存してから最新版を開き直します。

原稿とトークンはブラウザーから GitHub に直接送信されます。トークンは開いているタブ内にのみ保持します。GitHub に保存する対象は UTF-8 の原稿（1 MiB 以内）です。画像や PDF を Git で管理するときは別途リポジトリに追加してください。

## Cloudflare Workers に配備

[公開版の ReportDown Studio](https://reportdown-studio.rpiuser1923.workers.dev/)

Wrangler で Cloudflare にログインした環境で `npm.cmd run deploy` を実行します。Workers Static Assets に配備されるのは `dist/` のアプリのみです。開いた原稿や画像、ブラウザーの下書きはビルドに含まれません。[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)

## 記法の例

```markdown
# 測定結果

電圧 `V` と電流 `I` を測定した。@fig:回路図 の回路を使い、@tbl:測定値 に結果を示す。

![回路図](img/circuit.svg)

電圧 (V) | 電流 (mA)
1.0 | 10.1
2.0 | 20.0
tbl: 測定値

R = \frac{V}{I} {eq:resistance}

抵抗は @e:resistance から計算した。測定手順は先行研究 (@c:lab) に従った。

# 参考文献

- (@c:lab) 実験実習資料, 2026.
```

- 図・表・式は章ごとに独立して採番されます。第1章の前に定義した要素は `図0.1` のように表示されます。
- 図は図タイトルで参照します。`![回路図](img/circuit.svg)` なら `@fig:回路図` と書きます。本文との境界を明示するには `@fig:{回路図}` を使えます。旧記法の `@circuit.svg` は `@fig:回路図` に置き換えてください。同じタイトルの図を区別するには、定義の末尾に `{fig:setup}` を付けて `@fig:setup` で参照します。表・式の明示 ID は `{tbl:data}`、`{eq:resistance}` のように書きます。
- 本文に `図1.1` などを入力すると、エディタが対象と結び付けます。保存した原稿では参照を保持するために ID が使われます。`@eq:prev` や `@fig:next` の後で **Tab** または **Enter** を押すと、その時点の参照先に置き換わります。
- ブロック数式は `E = mc^2` や `\frac{V}{I}` を前後に空行を置いて書きます。連続した数式行は1つにまとめて採番され、等号などの位置が揃います。式の最後に `{eq:id}` を付けると参照できます。従来の `$$` 形式も読み込めます。
- インライン式とブロック式では `9.8 [m/s^2]` のように書くと、単位の前に空きが入り、角括弧付きの立体で表示されます。通常の角括弧は `A\[i\]` のようにエスケープします。
- 表には `csv`・`tsv` フェンス、`{r=2}`・`{c=2}` のセル結合が使えます。`mermaid: キャプション` フェンスは番号付きの図になります。
- `#` の前と `<bp />` の位置で改ページします。ページに収まる段落、図、表と、後続ブロックを伴う見出しはまとめて次ページに送ります。単体で1ページを超える要素には警告が出ます。その場合の分割はブラウザーの印刷処理に従います。

詳しい記法は [ReportDown仕様.md](ReportDown仕様.md) を参照してください。

## パーサーを使う

`src/reportdown.js` はエディタと独立した ES モジュールです。`parseReport` が構文トークン、採番済みの参照先、診断を返し、`renderReport` が HTML フラグメントを返します。Mermaid の SVG 描画とページ分割はブラウザー側の `src/layout.js` が担当します。

```js
import { parseReport, renderReport } from './src/reportdown.js';

const report = parseReport('# 目的\n\n計測精度を確認する。');
console.log(report.diagnostics);
console.log(renderReport(report));
```

`npm.cmd test` でパーサーと参照編集のテスト、`npm.cmd run build` で配布用のビルドを実行できます。
