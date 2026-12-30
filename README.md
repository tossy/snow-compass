# Snow Compass

行く日を選ぶと、ゲレンデがおすすめ順に並ぶ個人用の Web アプリ。
サーバーもデータベースも持たず、GitHub Actions が1日3回データを集めて GitHub Pages に公開する。

```
GitHub Actions (05:17 / 07:43 / 11:41 JST、実際は遅れることがある)
  └─ collector/  Surf&Snow の積雪・営業状況 + Open-Meteo の予報 → data/*.json をコミット
       └─ web/   data/*.json を読んでスコア計算・表示（Vite + React + TypeScript）
```

## ディレクトリ

| パス | 内容 |
|------|------|
| `collector/` | データ収集（Python, uv） |
| `data/master/resorts.json` | ゲレンデのマスタ。手で編集する |
| `data/master/origins.json` | 選べる出発地 |
| `data/master/road_info.json` | 道路情報サイトへのリンク（全国共通 + 県別）。手で編集する |
| `data/latest.json` | 直近7日の積雪、過去2日+8日分の予報（山頂・中腹・ベースの標高別）、今季の降雪の累計（11/1〜前日）。毎回上書き |
| `data/climate/normals.json` | 降雪の平年値。ゲレンデ × シーズン内の日ごとの累計（過去10シーズンの平均）。年1回作り直す |
| `data/pistes/<id>.json` | コース地図。コースとリフトの線（OpenStreetMap）。`index.json` は本数の一覧 |
| `data/history/<season>.json` | シーズンごとの積雪履歴（ゲレンデ × 日付） |
| `data/forecasts/<YYYY-MM>.jsonl` | その日に出た予報のスナップショット。1日1回・追記のみ。分析用で、サイトには載せない |
| `web/` | 画面。スコア計算は `web/src/domain/score.ts` |
| `web/public/llms.txt` | AI エージェント向けの案内（JSON の場所と読み方） |
| `docs/scoring.md` | スコアの計算ロジックの説明 |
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

ゲレンデは Surf&Snow の ID（URL `r####s.htm` の `r####`）から追加できる。標高・コース・座標・車の所要時間を自動で埋める。

```sh
cd collector
uv run python -m snow_collector.add_resorts 長野県 r0041:hakuba-goryu:"Hakuba Goryu"
```

`official_url` は `data/master/resorts.json` を手で編集する。

1日券の価格・ライブカメラ・アクセス（車 / 電車 / 路線バス）・バスツアーのページは、Surf&Snow から埋められる。

```sh
uv run python -m snow_collector.enrich_master           # 空の項目だけ埋める（手で直した値は残る）
uv run python -m snow_collector.enrich_master --force   # ページの値で上書きする（シーズン初めの価格更新）
```

1日券は大人の通常料金で、平日・休日・特定日で分かれるときはいちばん高い額。Surf&Snow に料金ページがないゲレンデは `null` のままなので手で入れる。

出発地は `data/master/origins.json` に追加し、各ゲレンデの `drive_minutes` にその ID の値（分）を足す。

`build_master.py` は初回にマスタを作ったスクリプト。再実行すると手で直した内容を上書きする。

## 画面

| 表示 | 内容 |
|------|------|
| ランキング | 行く日のスコア順。カードを開くと内訳・日別スコア・予報・降雪の平年比・今シーズンの積雪グラフ・コース地図 |
| 降雪 | この先7日間の降雪予報の多い順。日ごとの棒と合計、平年比 |
| 地図 | スコア・新雪・積雪を色で表示（MapLibre GL + OpenStreetMap） |
| 比較 | 最大3か所を横に並べ、積雪の推移を重ねる |

カードを開くと、リフトの本数、1日券、ライブカメラ、アクセス、周辺の宿（Google マップ検索）、道路情報へのリンクも出る。

### リンクで状態を渡す

`?date=2026-12-30&origin=setagaya&preset=powder&area=新潟県&view=map&resort=kagura-ski-resort`

どれも省略できる。`resort` を付けるとそのゲレンデのカードが開く。画面を操作すると URL も追従する。

### オフライン

Service Worker（`vite-plugin-pwa`）が画面と最後に読んだデータを端末に残す。圏外でも前回のデータで開ける。データは通信できれば常に新しいものを取りにいく。

## 平年値とコース地図を作り直す

どちらも毎日の収集には含まれない。手で実行してコミットする。

```sh
cd collector
uv run python -m snow_collector.build_normals   # 年1回、シーズンが終わったあと（Open-Meteo の過去データ、約1分）
uv run python -m snow_collector.build_normals appi-kogen   # ゲレンデを足したとき: 指定した分だけ計算し、ほかは残す
uv run python -m snow_collector.build_pistes    # ゲレンデを足したとき（Overpass API、約5分）
uv run python -m snow_collector.build_pistes hakuba-47 kagura-ski-resort   # 一部だけ
uv run python -m snow_collector.build_flats     # 緩斜面の区間だけ作り直す（OpenStreetMap には問い合わせない、約2分）
```

- 平年比は、気象モデルの降雪量どうしを比べた目安。モデルの値は豪雪地で実際より少なく出るので、量そのものは画面に出さない。
- コース地図は半径5km 以内を取る。OpenStreetMap にスキー場の範囲（`landuse=winter_sports`）があれば、その中のコースを `own: true` にして、隣のゲレンデは薄く描く。
- コースとリフトのデータは © OpenStreetMap contributors（ODbL）。
- コース地図は MapLibre GL の 3D 表示。地形は Mapterhorn の標高タイル（鍵不要）、高さは1.4倍に強調。右上のボタンで 2D に切り替えられる。
- 雨雪の境: 標高別の予報の表に「雪の下限」を出す。山頂・中腹・ベースの雨と雪の量から、降るものの半分が雪になる標高を 50m 単位で求める（`web/src/domain/snowline.ts`）。ランキング JSON にも `snow_line` として入る。
- 緩斜面: 自分のコースのうち、斜度 5度未満が 100m 以上続く区間。標高タイル（Mapterhorn）から計算し、`data/pistes/<id>.json` の `flats` に入れる。地図では白い点線。スノーボードが止まりやすい場所の目安で、雪質や圧雪の状態は含まない。
- 等高線: 3D 用と同じ標高タイルから端末で計算する（`maplibre-contour`）。地図の「等高線」ボタンで消せる。選択は端末に残る。
- 3D のライブラリは 1MB を超えるので、地図を開いたときだけ読み込む。オフライン用には、一度開いたあとで端末に残る。全体の「地図」タブも同じライブラリを使う（平面、地形なし）。

## エージェント向けの JSON

ビルド時に `web/scripts/build-api.mjs` が、画面と同じ `score.ts` でランキングを計算して書き出す（リポジトリにはコミットしない）。

| パス（サイトのルートから） | 内容 |
|------|------|
| `llms.txt` | 入口。下のファイルの場所と項目の意味 |
| `data/api/index.json` | 使える日付・出発地・プリセット |
| `data/api/ranking/<日付>/<出発地>/<プリセット>.json` | その条件のランキング。スコアの内訳つき |
| `data/api/scoring.md` | `docs/scoring.md` のコピー |

## データ量の見通し

- `latest.json` は毎回上書き（約190KB）。`history/<season>.json` は1シーズン約100KB
- git の履歴は1日3コミット程度で年に十数MB増える見込み。GitHub の目安（リポジトリ1GB、1ファイル100MB、Pages 1GB）に対して十分小さい
- 分析は DuckDB で JSON を直接読める。Parquet や Iceberg に変える必要は当面ない
- 予報スナップショットは1日約25KB、年に約9MB。月ごとのファイルに分けている

予報と実績を突き合わせる例（DuckDB）:

```sql
SELECT issued, resort_id, unnest(target_dates) AS target_date, unnest(snowfall_cm) AS snowfall_cm
FROM read_json('data/forecasts/*.jsonl');
```

## 情報源

- 積雪・雪質・営業状況: [SURF&SNOW](https://surfsnow.jp/)（1日3回、1秒間隔で取得）
- 予報: [Open-Meteo](https://open-meteo.com/)（山頂とベースの標高を指定）
- 車の所要時間: OSRM の経路時間を、実測済みの新宿発の時間に合わせて補正した目安。渋滞と雪道は含まない
