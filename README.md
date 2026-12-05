# ふたりの予定（kira）

カップル2人専用の予定共有アプリ。シフト勤務の予定と相手の予定を、色分けして1つのカレンダーに重ねて表示します。

- Vite + React + TypeScript / Supabase（Auth + PostgreSQL）/ Vercel
- スマホファースト・PWA（ホーム画面に追加できる）

## できること（MVP）

| 画面 | 内容 |
|---|---|
| 月カレンダー | 未芽＝コーラル、ゆうくん＝ブルー、二人の予定＝2色。両方に予定がある日は上端に2色のライン。下に今月の予測給料（勤務先別＋合計） |
| 日詳細 | 人ごとの予定一覧と「二人とも空いてる時間」（9:00〜24:00 の中で1時間以上） |
| 予定の追加・編集 | タイトル・誰の予定（自分／相手／二人）・カテゴリ・日付・時刻 or 終日・メモ |
| シフト取り込み | テキストを貼る → プレビューで修正 → 一括登録（`has_shifts` が true の人だけに表示） |
| シフト編集 | 勤務先・時刻・休憩を編集すると給料見込みを再計算 |

### シフト貼り付けの書式

```
1 学校
2 11:30~17:00 バズ 19:00~24:00 カラオケ
3 ゆうくん
6 11:30~17:00 バズ ゆうくん
```

- 行頭が日付（`2(火)` `2日` も可）。全角数字・`〜` `～` `-`、空白なし（`11:30~17:00バズ`）にも対応
- `時刻 + 勤務先キーワード` → シフト。キーワードは `workplaces.keyword`（バズ／カラオケ／ニコラシカ）
- 勤務先だけ（`12 ニコラシカ`）→ `workplaces.default_start/default_end` の時刻。未設定ならプレビューで入力
- `ゆうくん`（または相手の表示名）→ 終日の「二人の予定」、`学校`・`大学`・`ゼミ` → 学校、`休み` `×` → 何もしない
- `1月` のような見出し行で対象月を切り替えられる
- 「登録済みシフトを置き換える」にチェックを入れると、その月の自分のシフトを消してから登録する（貼り直しても二重にならない）

### 給料計算のルール

- 22:00〜翌5:00 は時給 × `late_night_rate`（1.25）
- 休憩は `break_rule`（`[{"atLeast": 分, "break": 分}]`）から自動で決める。プレビューや編集画面で上書きできる
  - バズストア：6時間を超えたら45分（「6時間まで休憩なし」の解釈。違ったら `break_rule` を書き換える）
  - カラオケ：8時間以上で30分
  - ニコラシカ：休憩なし（固定シフト）
- 休憩をいつ取るかは分からないので、通常の時間帯から先に差し引く近似です
- `19:00~24:00` のように終了が開始以前なら日付をまたぐ勤務として扱う（DB には `00:00` で保存）

## セットアップ

1. **Supabase**
   1. プロジェクトを作成
   2. Authentication → Sign In / Providers → Email で **「Allow new users to sign up」を OFF**（招待制）
   3. Authentication → Users → **Invite user** で2人を招待。届いたメールからパスワードを設定してもらう
      （Authentication → URL Configuration の Site URL を Vercel の URL にしておく）
   4. SQL Editor で `supabase/schema.sql` を実行
   5. ファイル末尾のコメントにある `insert into public.profiles ...` を、2人のメールアドレスに書き換えて実行
      （profiles に行がないアカウントはログインしても何も見えません）
   6. ニコラシカの固定時間があれば設定：
      `update workplaces set default_start='18:00', default_end='23:00' where keyword='ニコラシカ';`
2. **ローカル**
   ```sh
   cp .env.example .env.local   # Supabase の URL と anon key を入れる
   npm install
   npm run dev
   ```
3. **Vercel**：リポジトリをインポートし、環境変数 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` を設定（Framework: Vite）

### ログインまわり

- 招待メール・パスワード再設定メールのリンクを開くと、アプリがURLのトークンを読んでログインし、**パスワード設定画面**を出す。設定後はカレンダーへ
- マジックリンクで来た場合は、そのままカレンダーへ
- 対応するリンクの形：`#access_token=…&type=…`（Supabase 標準）／`?code=…`（PKCE）／`/auth/confirm?token_hash=…&type=…`（メールテンプレートをカスタムした場合）
- 期限切れ・使用済みのリンクは、ログイン画面にエラーを表示
- ログイン画面の「パスワードを忘れた・まだ決めていない」で再設定メールを送れる
- Supabase 側：Authentication → URL Configuration の **Site URL** をアプリのURLに、**Redirect URLs** に `https://<アプリのURL>/**` を追加しておく

### デモモード

`VITE_DEMO=1`（または Supabase の環境変数なし）で起動すると、ブラウザの localStorage だけで動きます。
どんなメールでも未芽としてログイン、`b` や `yuu` を含むメールならゆうくん。

## 開発

```sh
npm test          # パーサー・給料計算・空き時間のテスト
npm run build     # 型チェック + ビルド
node scripts/render-icons.cjs   # public/icons/*.svg から PNG を再生成（Playwright が必要）
```

主なファイル：

- `src/lib/shiftParser.ts` シフト貼り付けのパーサー
- `src/lib/pay.ts` 給料計算・休憩ルール
- `src/lib/freeTime.ts` 二人の空き時間
- `src/lib/api.ts` Supabase / デモのデータ層
- `supabase/schema.sql` テーブル・RLS・勤務先マスタ

## まだやっていないこと

- 手紙リマインダー（仕様上「任意・後回し可」）
- リアルタイム同期（今はアプリに戻ったときに再取得）
- 勤務先マスタを画面から編集（今は SQL で更新）
