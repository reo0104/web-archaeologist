# Web Archaeologist

**Webを読むのではなく、Webの構造そのものを発掘・探索する**インタラクティブなサイト構造クローラー＆ネットワークグラフ可視化ツール（MVP v0.1）です。

URLを入力するだけで内部ページを非同期クロールし、ページ階層・内部リンク関係・見出し構造（H1〜H6）・リンク切れ・孤立ページ・重複タイトルなどをリアルタイムに可視化・分析します。

- **Production Frontend (Vercel):** https://web-archaeologist.vercel.app
- **Production Backend API (Google Cloud Run):** https://web-archaeologist-api-384471056146.asia-northeast1.run.app

---

## 主な機能

- **リアルタイム発掘（SSE）**: `GET /api/crawl/stream` により、1ページ発掘するたびにグラフ上へノード・エッジがリアルタイム追加されます（最大ページ数 30/50/100、最大階層 2/3/4、途中停止対応）。
- **インタラクティブ・ネットワークグラフ**: `react-force-graph-2d` (Canvas) による60fps描画。階層・エラー状態別の色分け、被内部リンク数（`in_degree`）に応じたノードサイズ、ズーム/パン/ドラッグ、ホバー・選択時の隣接ハイライト＆減光。
- **共通ナビ（Boilerplate）自動除外**: 全ページの70%以上からリンクされるURLや `<header>` / `<nav>` / `<footer>` 内のみのリンクを自動判定し、ワンクリックでヘアボール化を解消（デフォルトON）。
- **ページ詳細サイドパネル**: HTTPステータス、階層、Canonical、Description、被リンク/発リンク/外部リンク数、H1〜H6見出しツリー、リンク元・リンク先一覧（クリックでカメラ移動＆選択切替）。
- **サイト構造分析レポート**: リンク切れ、リダイレクト、孤立ページ、重複タイトル、被リンク上位10ページをモーダルで一覧確認・ノードジャンプ。
- **検索・フィルタ & エクスポート**: URL/タイトルのインクリメンタル検索、ステータス/階層フィルタ、`CrawlResult` JSON および Excel対応 UTF-8 BOM付き CSV のダウンロード。
- **セキュリティ・負荷制御**: DNS解決後の全IPチェック（リダイレクト先含む）によるSSRF対策、同時接続数最大5、最大100ページ、全体タイムアウト45秒のハードリミット、AI API非依存・DBレス設計。

---

## アーキテクチャ & 技術スタック

| レイヤー | 技術 | ホスティング |
| --- | --- | --- |
| Frontend | Next.js 15 (App Router) / TypeScript / Tailwind CSS / `react-force-graph-2d` / `lucide-react` | Vercel (Hobby) |
| Backend | Python 3.12 / FastAPI / `httpx` (Async) / `beautifulsoup4` / `lxml` | Google Cloud Run |

```text
web-archaeologist/
├── frontend/                  # Next.js (App Router)
│   ├── src/
│   │   ├── app/               # layout.tsx, page.tsx, globals.css
│   │   ├── components/        # HeaderBar, GraphCanvas, ControlPanel, NodeDetailPanel, SiteAnalyticsModal, ExportButton
│   │   ├── hooks/             # useCrawlStream.ts (SSEパーサ・状態管理)
│   │   └── types/             # graph.ts (共通データ契約)
│   └── package.json
└── backend/                   # FastAPI (Docker / Cloud Run)
    ├── app/
    │   ├── main.py            # FastAPIエントリポイント・CORS・SSE
    │   ├── models.py          # Pydanticスキーマ
    │   ├── security.py        # SSRF対策・URL正規化・静的アセット除外
    │   ├── crawler.py         # 非同期BFSクローラー
    │   └── analyzer.py        # 共通ナビ判定・構造分析
    ├── tests/                 # pytest 単体・統合テスト
    ├── requirements.txt
    └── Dockerfile
```

---

## ローカル開発手順

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS / Linux:      source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8080
```

テスト実行:

```bash
cd backend
pytest -v
```

### 2. Frontend (Next.js)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

ブラウザで `http://localhost:3000` を開くと利用できます。

---

## API仕様

| Method | Path | 説明 |
| --- | --- | --- |
| `GET` | `/health` | ヘルスチェック（`{"status": "ok"}`） |
| `GET` | `/api/crawl/stream` | SSEストリームでクロール実行。クエリ: `url` (必須), `max_pages` (1〜100, default=50), `max_depth` (0〜5, default=3) |

### SSEイベント
- `event: node` — 発掘された `PageNode` (JSON)
- `event: edge` — 既知ノード間で接続された `PageEdge` (JSON)
- `event: progress` — `{"crawled": number, "queued": number, "max_pages": number}`
- `event: complete` — 最終確定した `CrawlResult` (JSON)
- `event: error` — `{"message": string}`

---

## デプロイ手順

### Backend (Google Cloud Run)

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
  --set-env-vars="ALLOWED_ORIGINS=https://<your-app>.vercel.app,http://localhost:3000" \
  --quiet
```

### Frontend (Vercel)
1. Vercel で本リポジトリをインポートし、**Root Directory** を `frontend` に設定。
2. 環境変数 `NEXT_PUBLIC_API_BASE_URL` に Cloud Run の URL を設定してデプロイ。
