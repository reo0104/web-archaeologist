# Web Archaeologist

**「Webを読むのではなく、Webの構造そのものを発掘・探索する」**
指定したURLを起点に内部ページを非同期クロールし、ページ階層・内部リンク関係・見出し構造（H1〜H6）・構造的欠陥をインタラクティブなネットワークグラフとしてリアルタイムに可視化・分析するWebアプリケーション（MVP v0.1）です。

- **Production Frontend (Vercel):** https://web-archaeologist.vercel.app
- **Production Backend API (Google Cloud Run):** https://web-archaeologist-api-384471056146.asia-northeast1.run.app
- **Health Check:** https://web-archaeologist-api-384471056146.asia-northeast1.run.app/health

---

## 目次

1. [コンセプト・設計方針](#コンセプト設計方針)
2. [主な機能](#主な機能)
3. [使い方ガイド（PC / スマートフォン）](#使い方ガイドpc--スマートフォン)
4. [グラフ可視化・構造分析ルール](#グラフ可視化構造分析ルール)
5. [アーキテクチャ & 技術スタック](#アーキテクチャ--技術スタック)
6. [セキュリティ・負荷制御（SSRF対策）](#セキュリティ負荷制御ssrf対策)
7. [API・SSE・データモデル仕様](#apisseデータモデル仕様)
8. [ローカル開発・テスト手順](#ローカル開発テスト手順)
9. [本番デプロイ手順](#本番デプロイ手順)

---

## コンセプト・設計方針

- **Web開発者・SEO担当者向け：** リンク切れ、リダイレクト、孤立ページ、重複タイトル、内部リンクの偏りを視覚的に発見。
- **一般ユーザー・調査者向け：** URLを入力するだけで、普段見えないWebサイトの全体像や情報設計を直感的に探索。
- **AIエージェント連携基盤（将来拡張）：** アプリ内部ではLLMを一切呼び出さず（AI API非依存）、純粋なサイト構造データ（`CrawlResult` JSON / CSV）を生成・出力。
- **低コスト・DBレス運用：** データベースを持たずクロール結果はフロントエンドのメモリ（React State）で管理。Vercel（Hobby）＋ Google Cloud Run（最小インスタンス0・512MiB）で維持費を最小化。

---

## 主な機能

| 機能 | 内容 |
| --- | --- |
| **リアルタイム発掘（SSE）** | `GET /api/crawl/stream` 経由で1ページ発掘するたびにグラフへノード・エッジをリアルタイム描画。進捗％・取得中パス表示、最大ページ数（30/50/100）・最大階層（2/3/4）・他言語パス除外・途中停止に対応。 |
| **本文優先クロール & 打ち切り明示** | 同一階層では本文リンクをナビ専用リンクより優先して発掘。上限到達時の未探索件数・タイムアウト・外部リンク対象外件数・他言語スキップ件数を明示。 |
| **インタラクティブ・グラフ** | `react-force-graph-2d` (Canvas) により100ノード規模でも滑らかに描画。完了後・共通ナビ切替後の自動フィット、ラベル衝突回避、起点の二重リング強調、ホバー/選択時の隣接ハイライト＆減光。 |
| **共通ナビ自動除外トグル** | ヘッダー/フッター/ナビ内のみのリンクや全ページ共通リンクを自動判定し、ワンクリックでグラフの「毛玉化（ヘアボール）」を解消（デフォルトON）。 |
| **ページ詳細パネル / ボトムシート** | タイトル、URL（コピー・外部リンク）、HTTPステータス、階層、Canonical、Meta Description、被/発/外部リンク数、H1〜H6見出しツリー、リンク元・リンク先一覧（クリックでカメラ移動＆選択切替）。 |
| **サイト構造分析レポート** | 総ページ数・総内部リンク数・最大階層・発掘時間KPIと、被リンク上位10ページ・リンク切れ・リダイレクト・孤立ページ・重複タイトルの各タブ一覧（クリックで対象ノードへ移動）。 |
| **インクリメンタル検索・フィルタ** | URL/タイトルのリアルタイム検索（一致ハイライト＆Enter/クリックでフォーカス）、ステータス（正常/エラー/リダイレクト）・階層フィルタ。 |
| **ヘルプチップ & 使い方ガイド** | 各機能・専門用語の `?` ヘルプチップ（PCホバー/スマホタップ対応）およびヘッダー右上の `?` 使い方ガイドモーダル。 |
| **モバイル最適化UI** | モバイルでは2段入力ヘッダー、初期折りたたみ探索ピル、下から開くボトムシート詳細パネル、拡大タップ領域・`touch-action: none` で快適に操作可能。 |
| **保存・共有（PNG / JSON / CSV / URL）** | 現在のグラフのPNG画像保存、同じ条件で自動発掘する共有URL（`?url=...&pages=...&depth=...&excludeLocale=...`）のコピー、`CrawlResult` JSON・UTF-8 BOM付き CSV 出力に対応。 |

---

## 使い方ガイド（PC / スマートフォン）

### 基本の3ステップ

1. **URLを入力して発掘開始**
   - 上部バーに対象URL（`https://` 省略時は自動補完）を入力し、最大ページ数・最大階層を選択して「発掘開始」を押します（初回画面のサンプルサイトボタンからも即試せます）。
   - 途中でも「停止」ボタンでクロールを中断でき、その時点までに発掘したデータで探索・分析・エクスポートが可能です。
2. **ネットワークグラフを探索**
   - 気になるノードをクリック/タップしてページ詳細（見出し構造やリンク関係）を確認します。
   - 画面が線で密集している場合は「共通ナビを非表示」をON（デフォルト）にするとコンテンツ本来の繋がりが浮き彫りになります。
3. **構造分析＆エクスポート**
   - ヘッダーの「分析レポート」からリンク切れ・孤立ページ・重複タイトルを一括点検し、項目をクリックしてグラフ上の該当ノードへジャンプできます。
   - 「エクスポート」から JSON または CSV で結果を保存できます。

### 操作方法

| 操作 | PC（マウス） | スマートフォン（タッチ） |
| --- | --- | --- |
| **グラフ移動（パン）** | 背景ドラッグ | 1本指ドラッグ |
| **拡大・縮小（ズーム）** | マウスホイール / 右下ボタン | 2本指ピンチ / 右上ボタン |
| **ノード強調表示** | ノードにホバー | ノードをタップ |
| **ページ詳細表示** | ノードをクリック（右サイドパネル） | ノードをタップ（下からボトムシート） |
| **検索・フィルタ・凡例** | 左下コントロールパネル | 左下「探索・フィルタ」ピルボタン |
| **ヘルプ表示** | `?` にホバーまたはクリック | `?` をタップ |

---

## グラフ可視化・構造分析ルール

### ノードの色分け・サイズ・エッジ表現

| 要素 | ルール |
| --- | --- |
| **起点 (Depth 0)** | ゴールド `#F59E0B` |
| **階層 1** | シアン `#06B6D4` |
| **階層 2** | インディゴ `#6366F1` |
| **階層 3+** | パープル `#A855F7` |
| **エラー (`status >= 400` / `0`)** | 赤 `#EF4444`（階層色より優先） |
| **リダイレクト (`3xx`)** | ノード外周に点線リング表示 |
| **ノード半径** | `Math.min(14, 4 + Math.sqrt(in_degree) * 2)` |
| **エッジ（通常 / 選択時）** | 半透明線＋方向矢印。選択/ホバー時は発リンクをシアン・被リンクをゴールドで強調し他を減光 |

### 共通ナビ（Boilerplate）自動判定ロジック（`backend/app/analyzer.py`）
以下のいずれかを満たす内部リンクエッジを `is_boilerplate = true` と判定します：
1. **統計ルール：** 正常取得（2xx）ページ総数 $N \ge 5$ において、`in_degree / N >= 0.7`（全正常ページの70%以上からリンクされている）かつ `target != root_url`
2. **HTML構造ルール：** その遷移先リンクがページ内で `<header>`, `<nav>`, `<footer>` タグ内のみに出現していた場合

### 問題点・集計定義
- **リンク切れ (`broken_pages`)：** `status_code >= 400` または `status_code === 0`（接続エラー・タイムアウト）
- **リダイレクト (`redirect_pages`)：** `300 <= status_code < 400`（ただし末尾スラッシュ差など正規化後に同一ノードIDになるリダイレクトは自動追従して本体ページを取得）
- **孤立ページ (`orphan_pages` / `content_orphan_pages`)：** 全内部リンク基準で被リンク0の完全孤立ページと、共通ナビ除外時に孤立して見える（共通ナビからのみ接続された）ページを分けて表示
- **重複タイトル (`duplicate_titles`)：** 空文字を除き同一 `<title>` を持つURLが2件以上あるグループ
- **被リンク上位 (`top_linked_pages`)：** 取得済みページ群内での被内部リンク数（`in_degree`、上限 `total_pages - 1`）降順の上位10ページ
- **打ち切り・スキップ統計：** `stop_reason`（`completed` / `max_pages_reached` / `timeout` / `stopped`）、`unvisited_queue_count`、`skipped_external_link_count`、`skipped_locale_link_count`

---

## アーキテクチャ & 技術スタック

```mermaid
flowchart LR
  User["Browser (PC / Mobile)"] -->|HTTPS| Vercel["Frontend: Next.js 15 + Tailwind CSS + ForceGraph2D (Vercel Hobby)"]
  User -->|"GET /api/crawl/stream (SSE)"| CloudRun["Backend: FastAPI + Async BFS Crawler (Google Cloud Run)"]
  CloudRun -->|"SSRF Check (DNS + IP)"| Target["Target Website (HTTP/HTTPS)"]
  Target -->|"HTML Response"| CloudRun
  CloudRun -->|"node / edge / progress / complete"| User
```

### 技術スタック
- **Frontend:** Next.js 15 (App Router) / React 19 / TypeScript / Tailwind CSS / `react-force-graph-2d` / `lucide-react` → **Vercel**
- **Backend:** Python 3.12 / FastAPI / `httpx` (非同期HTTP) / `beautifulsoup4` + `lxml` / Pydantic v2 → **Google Cloud Run**
- **CI:** GitHub Actions（PR・`main` push ごとに Backend `pytest` と Frontend `typecheck` + `next build` を自動実行）

### ディレクトリ構成

```text
web-archaeologist/
├── .github/workflows/ci.yml   # Backendテスト & FrontendビルドCI
├── frontend/                  # Next.js (App Router)
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx               # メイン画面・状態統合
│   │   │   └── globals.css            # ダークテーマ・タッチ制御・スクロールバー
│   │   ├── components/
│   │   │   ├── HeaderBar.tsx          # レスポンシブURL入力・設定・実行/停止・ヘルプ
│   │   │   ├── GraphCanvas.tsx        # ForceGraph2D dynamic(ssr:false) ラッパー
│   │   │   ├── GraphCanvasInner.tsx   # Canvas描画・隣接ハイライト・ズーム操作
│   │   │   ├── ControlPanel.tsx       # 検索・共通ナビ除外トグル・フィルタ・凡例
│   │   │   ├── NodeDetailPanel.tsx    # ページ詳細（PC右パネル / モバイルボトムシート）
│   │   │   ├── SiteAnalyticsModal.tsx # 構造分析レポートモーダル
│   │   │   ├── ExportButton.tsx       # JSON / CSV エクスポート
│   │   │   ├── HelpTooltip.tsx        # PCホバー/スマホタップ両対応ヘルプチップ
│   │   │   └── HelpModal.tsx          # 使い方・操作ガイドモーダル
│   │   ├── hooks/
│   │   │   └── useCrawlStream.ts      # SSEストリーム受信・途中停止暫定集計フック
│   │   └── types/
│   │       └── graph.ts               # Frontend / Backend 共通型定義
│   └── package.json
└── backend/                   # FastAPI (Docker / Cloud Run)
    ├── app/
    │   ├── main.py            # FastAPIエントリポイント・CORS・SSEエンドポイント
    │   ├── models.py          # Pydanticスキーマ定義
    │   ├── security.py        # SSRF対策・URL正規化・静的アセット除外
    │   ├── crawler.py         # 非同期BFSクローラー（末尾スラッシュ追従対応）
    │   └── analyzer.py        # 共通ナビ判定・構造分析
    ├── tests/                 # pytest 単体・統合テスト（21テスト）
    ├── requirements.txt
    ├── requirements-dev.txt
    ├── Dockerfile
    └── .gcloudignore
```

---

## セキュリティ・負荷制御（SSRF対策）

1. **スキーム制限：** `http://` および `https://` のみ許可（`file://`, `ftp://`, `javascript:` 等は拒否）。
2. **多層SSRF対策（`security.py`）：**
   - `localhost` / `*.localhost` やIPリテラルを即時検査。
   - 非同期DNS解決（`getaddrinfo`）で取得した **すべてのIPv4/IPv6アドレス（IPv4-mapped IPv6含む）** に対し `is_private`, `is_loopback`, `is_link_local`, `is_multicast`, `is_reserved`, `is_unspecified` を検査し、1つでも該当すれば HTTP 400 で拒否。
   - リダイレクト先URLに対しても毎ホップ必ず同じSSRF検証を実行。
3. **URL正規化・対象外フィルタ：**
   - フラグメント（`#...`）とトラッキングクエリ（`utm_*`, `trk*`, `fbclid`, `gclid`, `original_referer`, `refId`, `trackingId`, `lipi` 等）を除去し、残存クエリをキー順ソートして重複ノードを防止。
   - ルート `/` 以外の末尾スラッシュを統一し、`netloc` 完全一致の同一ドメインのみ内部リンク扱い（サブドメインは外部リンク扱い）。
   - 画像・PDF・ZIP・動画・CSS/JS・フォント等の非HTML拡張子はクロール対象外。
   - `exclude_locale_paths=true`（フロントエンド既定ON）時は、起点と異なる言語パス（`/ja/`, `/es/`, `/zh-hans/` 等）をスキップ。
4. **負荷・リソースハードリミット：**
   - 同時接続数最大 `5`（`asyncio.Semaphore(5)`）、1リクエスト `connect=5s / read=8s`、クロール全体タイムアウト `45秒`、1レスポンス読み取り上限 `2MiB`、最大ページ数ハードリミット `100`、最大階層 `5`。
   - User-Agent: `WebArchaeologistBot/0.1` を明示。

---

## API・SSE・データモデル仕様

### エンドポイント

| Method | Path | パラメータ | レスポンス |
| --- | --- | --- | --- |
| `GET` | `/health` | なし | `{"status": "ok"}` |
| `GET` | `/api/crawl/stream` | `url` (必須), `max_pages` (1〜100, default=50), `max_depth` (0〜5, default=3), `exclude_locale_paths` (bool, default=false) | `text/event-stream` (不正URL/SSRF/DNS失敗時は日本語メッセージで HTTP 400) |

### 共有URLクエリパラメータ（Frontend）
- `https://web-archaeologist.vercel.app/?url=https://docs.python.org/3/&pages=30&depth=2&excludeLocale=1` の形式でアクセスすると、条件を復元して自動的に発掘を開始します。

### SSEイベント形式
- `event: node` — 1ページ発掘するたびに送信（`PageNode` JSON）
- `event: edge` — 既知ノード間で接続された内部リンク（`PageEdge` JSON）
- `event: progress` — `{"crawled": 12, "queued": 25, "max_pages": 50, "current_url": "...", "current_path": "/about"}`
- `event: complete` — クロール＆構造分析完了時に確定 `CrawlResult` JSON（全ノードの確定 `in_degree`・`is_boilerplate` 付き `edges`・打ち切り統計込み `summary`）を送信
- `event: error` — `{"message": "..."}`

### `curl` での動作確認例

```bash
curl -N "http://localhost:8080/api/crawl/stream?url=https://docs.python.org/3/&max_pages=10&max_depth=2&exclude_locale_paths=true"
```

### エクスポート形式
- **PNG画像 (`.png`)：** 現在のネットワークグラフをダーク背景＋サイトクレジット付きで高解像度PNG保存。
- **JSON (`.json`)：** `CrawlResult` (`{ root_url, nodes, edges, summary }`) を整形出力。
- **CSV (`.csv`)：** UTF-8 BOM付き。カラム：`id, url, path, title, status_code, depth, in_degree, out_degree, external_link_count, is_redirect, is_broken, canonical_url, meta_description, headings_count`。

---

## ローカル開発・テスト手順

### 1. Backend (FastAPI / Python 3.12)

```bash
cd backend
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8080
```

テスト実行（全21テスト）：

```bash
cd backend
pytest -v
```

### 2. Frontend (Next.js 15 / Node.js 22+)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

型チェック & 本番ビルド検証：

```bash
cd frontend
npm run typecheck
npm run build
```

ブラウザで `http://localhost:3000` を開くと利用できます。

---

## 本番デプロイ手順

### 1. Backend (Google Cloud Run)

カンマ区切りの `ALLOWED_ORIGINS` を安全に渡すため、YAMLファイル（例: `env.yaml`）を用意してデプロイします：

```yaml
# env.yaml（Git管理外）
ALLOWED_ORIGINS: "https://<your-app>.vercel.app,http://localhost:3000"
```

```bash
gcloud run deploy web-archaeologist-api \
  --project=<YOUR_PROJECT_ID> \
  --region=asia-northeast1 \
  --source=./backend \
  --allow-unauthenticated \
  --memory=512Mi \
  --cpu=1 \
  --min-instances=0 \
  --max-instances=2 \
  --timeout=120 \
  --env-vars-file=env.yaml \
  --quiet
```

### 2. Frontend (Vercel)

1. Vercel で本リポジトリをインポートし、**Root Directory** に `frontend` を指定します。
2. Environment Variables に以下を設定します：
   - `NEXT_PUBLIC_API_BASE_URL` = `https://<your-cloud-run-service>.run.app`
3. デプロイ完了後、Vercel の本番ドメインが Cloud Run の `ALLOWED_ORIGINS` に含まれていることを確認します。
