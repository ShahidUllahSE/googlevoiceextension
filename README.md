# Google Voice SMS Campaign

Professional monorepo for sending templated bulk SMS from CSV via Google Voice.

## Architecture

```
googlevoiceextension/
├── apps/
│   ├── extension/          # Chrome extension (Vite + TypeScript)
│   └── server/             # Express API (CSV, templates, campaigns)
├── packages/
│   └── shared/             # Shared types, CSV parser, template engine
├── sample-contacts.csv     # Example CSV
└── scripts/                # Utility scripts
```

### Flow

1. **Upload CSV** → Express parses contacts (`name`, `number`, `designation`, etc.)
2. **Pick template** → placeholders like `{{name}}`, `{{designation}}`
3. **Start campaign** → extension opens Google Voice and sends one SMS every 30s (configurable)
4. **Track progress** → dashboard shows sent/failed status

## Prerequisites

- Node.js 20+
- Google Chrome
- Logged-in [Google Voice](https://voice.google.com) account

## Setup

```bash
npm install
cp .env.example .env
node scripts/generate-icons.mjs
npm run build
```

## Development

Run both server and extension watcher:

```bash
npm run dev
```

Or separately:

```bash
npm run dev:server      # http://127.0.0.1:3001
npm run dev:extension   # builds extension to apps/extension/dist
```

### Load extension in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select `apps/extension/dist`

### Open dashboard

- Click extension icon → **Open Dashboard**
- Or open `src/dashboard/index.html` from the built extension

## CSV format

```csv
name,number,designation,company,email
Alice Johnson,+15551234567,Sales Manager,Acme Corp,alice@acme.com
```

Column names are auto-detected (`phone`, `mobile`, `full_name`, etc. also work).

## API endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| POST | `/api/csv/upload` | Upload CSV file |
| POST | `/api/csv/parse` | Parse CSV text |
| GET | `/api/templates` | List templates |
| POST | `/api/templates` | Create template |
| POST | `/api/campaigns` | Create campaign |
| POST | `/api/campaigns/:id/start` | Start campaign |
| GET | `/api/campaigns/:id/next` | Get next message |
| POST | `/api/campaigns/:id/result` | Mark send result |

## Important notes

- Uses **Google Voice web UI automation** (no official bulk SMS API).
- UI selectors may need updates if Google changes their layout.
- Use only for **opted-in contacts** and reasonable send volumes.
- Default delay: **30 seconds** between messages.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Server + extension watch |
| `npm run build` | Build all packages |
| `npm run typecheck` | TypeScript check |
