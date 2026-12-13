# ねくすてドパガキ 🧠✨

脳汁どばどばの英文法四択ゲーム。原作「Next Stage DOPA（ドパステ）」を、**毎日つづけたくなる**方向に作り直したもの。
スマホのブラウザで開いて「ホーム画面に追加」すれば、アプリのようにオフラインで遊べます。

## 遊び方

| | |
|---|---|
| 🗺️ **ワールドマップ** | 分野ごとのワールドを、6問1ステージで進む。★1〜3で評価、4ステージごとに **👹ボス戦** |
| 👹 **ボス戦** | ハート3つ・1問15秒。速く正解するほど大ダメージ。直前のステージの問題も混ざる総復習 |
| 🔁 **復習** | 間隔反復。正解するほど次に出るまでの間隔が伸び（10分→1日→3日→1週→16日→35日）、まちがえると振り出し |
| 📕 **まちがいノート** | 苦手な問題だけを集中して解く |
| ⏱️ **タイムアタック** | 60秒で何問とけるか。ミスは−5秒 |
| 🎰 **相棒ガチャ** | 19体の相棒。連れて行くと「ジェム+」「XP+」「クリティカル率+」「考える時間+」「50:50無料」「コンボガード」「ボス戦ハート+」などで助けてくれる。かぶると最大Lv5まで成長。10連はSR以上確定、60回で天井 |
| 🎯 **デイリーミッション** | 毎日3つ。全部達成でボーナス |
| 🔥 **連続記録** | 毎日遊ぶと伸びる。🧊フリーズで休んだ日をカバー |

正解するたびに：コンボ（10で FEVER×2、25で ×3）、⚡FAST、CRITICAL×2 / JACKPOT×5 / 神引き×10、紙吹雪・効果音・バイブ。

キーボード操作：`1`〜`4`（または `A`〜`D`）で回答、`Enter` で次へ。

## 問題データ

同梱しているのは、このリポジトリ用に作った**スターター問題60問**です。

自分の問題集で遊ぶには、**設定 → ファイルを読み込む** から次のどれかを選びます。データは端末の中（localStorage）にだけ保存されます。

- **JSON**：`[{ id, field, section, prompt, choices: [4つ], answer: 0〜3, explanation, translation, hint }]`
- **CSV**：`id, field, section, prompt, choice1, choice2, choice3, choice4, answer(1〜4), explanation, translation, hint`
- **原作のバックアップJSON**：学習記録・XP・ジェム・追加問題を引き継ぎます

`field` がワールド、`prompt` の `(    )` が空欄になります。

`index.html` と同じ場所に `questions.json` を置いた場合も自動で読み込みます。ただし、市販の問題集などの他人の著作物を公開リポジトリに入れないよう、`questions.json` は `.gitignore` に入れてあります。

## 開発

ビルドは不要です。ES モジュールを使っているので、ファイルを直接開くのではなく、何らかの HTTP サーバーで配信してください。

```bash
python3 -m http.server 8000   # → http://localhost:8000
npm test                      # ゲームロジックのテスト（Node 20+）
```

- `js/logic.js` … 採点・間隔反復・ステージ・ミッション・ガチャ（DOM に依存しない部分）
- `js/app.js` … 画面とプレイの流れ
- `js/fx.js` … 効果音（WebAudio で生成）と演出
- `js/questions.js` … スターター問題
- `sw.js` … オフライン用のキャッシュ

GitHub Pages（Settings → Pages → Branch: `main` / root）でそのまま公開できます。

### Android APK

`android/build_apk.py` で、原作APKのWebViewアプリを土台にAPKを作れます。Android SDKは不要で、Python 3 と Java 17 以降があれば動きます。

- アプリ名は「ドパガキ」、パッケージは `jp.nextstage.gaki` です。原作とは別アプリなので並べてインストールできます。
- 署名は v2 なので、Android 7 以降で動きます。
- アップデートするときは、毎回同じキーストアで署名してください。キーが変わると上書きインストールできません。

```bash
python3 android/build_apk.py --base 原作.apk --keystore release.p12 --storepass-file pass.txt \
  --apksig apksig-2.3.0.jar --questions questions.json --out next-dopagaki.apk
```

APK・キーストア・`questions.json` は `.gitignore` に入れてあります。
