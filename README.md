# Snow Compass

行く日を選ぶと、ゲレンデがおすすめ順に並ぶ個人用の Web アプリ。
サーバーもデータベースも持たず、GitHub Actions が1日2回データを集めて GitHub Pages に公開する。

```
GitHub Actions (07:30 / 12:00 JST)
  └─ collector/  Surf&Snow の積雪・営業状況 + Open-Meteo の予報 → data/*.json をコミット
       └─ web/   data/*.json を読んでスコア計算・表示（Vite + React + TypeScript）
```

## ディレクトリ

| パス | 内容 |
|------|------|
| `collector/` | データ収集（Python, uv） |
| `data/master/resorts.json` | ゲレンデのマスタ。手で編集する |
| `data/master/origins.json` | 選べる出発地 |
| `data/latest.json` | 直近7日の積雪と、過去2日+8日分の予報。毎回上書き |
| `data/history/<season>.json` | シーズンごとの積雪履歴（ゲレンデ × 日付） |
| `web/` | 画面。スコア計算は `web/src/domain/score.ts` |
| `.github/workflows/pages.yml` | 収集・ビルド・公開 |

## ローカルで動かす

```sh
# データ収集（Surf&Snow へ30リクエスト、1秒間隔）
cd collector
uv run python -m snow_collector.build_dataset
uv run pytest

# 画面
cd ../web
npm install
npm run dev      # data/ を web/public/data にコピーして起動
npm test
```

## データの決まり

- 取得できなかった値は `null`。`0` は「0 と報告された」ときだけ使う
- 1件の失敗では止めない。失敗は `latest.json` の `errors` に残す。3割を超えて失敗したら Actions を失敗させる
- 積雪履歴は毎回7日分を読み直すので、実行が数日抜けても次の実行で埋まる

## ゲレンデ・出発地を足す

- ゲレンデ: `data/master/resorts.json` に1件追加する。`surfsnow_id` は Surf&Snow の URL `r####s.htm` の `r####`。
  `drive_minutes` は出発地 ID ごとの車の所要時間（分）
- 出発地: `data/master/origins.json` に追加し、各ゲレンデの `drive_minutes` にその ID の値を足す

`collector/snow_collector/build_master.py` は初回にマスタを作ったスクリプト。再実行すると手で直した内容を上書きする。

## 情報源

- 積雪・雪質・営業状況: [SURF&SNOW](https://surfsnow.jp/)（1日2回、1秒間隔で取得）
- 予報: [Open-Meteo](https://open-meteo.com/)（山頂とベースの標高を指定）
- 車の所要時間: OSRM の経路時間を、実測済みの新宿発の時間に合わせて補正した目安。渋滞と雪道は含まない
