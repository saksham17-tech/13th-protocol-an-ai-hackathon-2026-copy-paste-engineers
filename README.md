<div align="center">

# VYORA

### Fitness that adapts to you.

**Voice-first AI fitness · Adaptive nutrition · OVULA women's wellness**

[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Ready-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License](https://img.shields.io/badge/License-Private-EF233C?style=for-the-badge)](#)

**India-first · Safety-aware · Privacy by design**

[Features](#-features) · [Quick Start](#-quick-start) · [Architecture](#-architecture) · [API Surface](#-api-surface) · [Safety](#-safety--compliance)

</div>

---

## Why VYORA exists

Most fitness apps treat workouts, food, and wellness as separate products.  
Users get **generic plans**, switch between tools, and quit when life changes.

**VYORA** is one connected environment:

| Pillar | What it does |
|--------|----------------|
| **AI Copilot** | Speak or type. Ask questions. Request plan changes. |
| **Adaptive Plans** | Diet + workouts shaped by goals, schedule, equipment, and constraints. |
| **OVULA** | Cycle-aware support with strict non-diagnostic boundaries. |
| **Reminders** | Reliable habit & medication reminders with quiet hours and opt-out. |
| **Safety layer** | No diagnosis. No prescription changes. Red flags escalate to care. |

> **Tagline:** Beyond workouts. Beyond routines. One intelligent journey.

---

## Features

### 1. AI Copilot (voice + text)

```
You  →  "No gym today, 20 minutes, knee is sore"
VYORA →  Safer indoor alternatives · shorter session · form cues
```

- Web Speech API input/output with **text fallback**
- Interruptible audio (`speechSynthesis.cancel`)
- User-controlled memory (view · edit · clear)
- Prompt-injection & medication-change guards
- Report unsafe or inaccurate AI answers

### 2. Adaptive diet & workout engine

| Capability | Detail |
|------------|--------|
| **Structured plans** | 7-day workout splits + meal slots with portion guidance |
| **India-first food** | Dal, millets, paneer, regional patterns — not only Western defaults |
| **Safe bounds** | Calorie floors, uncertainty labels (`±15%` / `±150 kcal`) |
| **Partial edits** | Change one meal or one day without rewriting the whole week |
| **Constraint-aware** | Equipment, outdoor/indoor, allergies, “my knee hurts” |

### 3. Medication & habit reminders

```
Draft → verify destination → consent → schedule
  → claim occurrence (idempotent)
  → deliver (email / SMS)
  → retry transient failures → pause / delete
```

- Verified email/phone only before outbound send  
- Quiet hours (default 22:00–07:00)  
- Privacy-preserving notification previews  
- Lookback recovery after process restarts  
- Opt-out / STOP supported  

### 4. OVULA — women's wellness companion

| Do | Don't |
|----|--------|
| Phase-aware tips & comfort strategies | Diagnose conditions |
| Activity adjustments & hydration cues | Replace clinicians |
| Red-flag escalation prompts | Claim certainty on disorders |
| Export / delete cycle data | Expose health data to partners |

### 5. Special Training · Community · Pro

- **TRAIN / EXPLORE / COMPETE** — progress, routes, opt-in leaderboards  
- **Community** — posts, comments, reporting, moderation hooks  
- **VYORA Pro** — consent-based trainer sharing & session workflows  
- **Local discovery** — gyms & places with Maps links and saved locations  

---

## Quick start

### Prerequisites

- **Node.js 20+**
- **npm**

### Setup

```bash
git clone https://github.com/saksham17-tech/VYORA.git
cd VYORA

cp .env.example .env
# Set JWT_SECRET to a long random string (≥ 32 chars)
```

Minimal `.env`:

```env
PORT=3000
NODE_ENV=development
JWT_SECRET=replace-with-a-long-random-secret-key-of-at-least-32-chars
DATABASE_PATH=./database/vyora.sqlite
DEFAULT_TIMEZONE=Asia/Kolkata

# Optional — app works with safe fallbacks if omitted
GEMINI_API_KEY=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
```

### Run

```bash
npm install
npm start
```

Open **http://localhost:3000** — a guest session is created automatically.

### Tests

```bash
npm test
```

**34 automated tests** run offline (no API keys required):

- AI safety · red-flag triage · prompt-injection defense  
- Plan schema validation · partial plan edits  
- Cross-user authorization isolation  
- Reminder recovery · quiet hours · idempotency  
- Gold-set evaluation harness (PRD safety categories)

---

## Architecture

```text
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Browser UI │────▶│  Express API     │────▶│  Plan Engine    │
│  voice/text │     │  JWT · CSP · CORS│     │  schema + rules │
└─────────────┘     └────────┬─────────┘     └────────┬────────┘
                             │                        │
                             ▼                        ▼
                    ┌──────────────────┐     ┌─────────────────┐
                    │  AI Safety Layer │     │  LLM (optional) │
                    │  red flags ·     │────▶│  Gemini / local │
                    │  injection guard │     │  structured JSON│
                    └──────────────────┘     └─────────────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │  SQLite / Postgres│
                    │  reminders · audit│
                    └──────────────────┘
```

**Design rule:** client inputs and model outputs are **untrusted**.  
The backend owns prompts, validation, rate limits, and safety checks.

### Codebase map

```text
VYORA/
├── backend/src/
│   ├── server.js              # bootstrap, CSP, CORS, errors
│   ├── db.js / db-postgres.js # SQLite + PostgreSQL dual driver
│   ├── middleware/            # auth, request context
│   ├── routes/                # auth, plans, chat, ovula, …
│   ├── services/              # planEngine, aiSafety, scheduler
│   └── test/                  # 34 automated tests
├── database/
│   ├── schema.sql             # SQLite (27 tables)
│   └── postgres_schema.sql    # production Postgres
├── frontend/public/
│   ├── index.html
│   ├── styles.css             # red / black editorial system
│   └── js/                    # modular modules (no innerHTML)
├── docs/                      # PRD traceability, changelogs
├── .env.example
└── package.json
```

---

## API surface (high level)

| Area | Examples |
|------|----------|
| **Auth** | Guest session · register · login · OTP · logout |
| **Plans** | `POST /api/plans/generate` · partial `PATCH` |
| **Chat** | Copilot messages · memory CRUD · AI report |
| **Reminders** | CRUD · quiet hours · opt-out · delivery logs |
| **OVULA** | Cycle entries · export · delete |
| **Training** | Logs · predictions · routes · leaderboards |
| **Admin** | Reports · feature flags · eval harness |

---

## Production database

Default: **SQLite** (`database/vyora.sqlite`) — zero config.

For multi-instance cloud (RDS, Neon, Supabase, Render):

1. Set `DATABASE_URL=postgres://…`
2. Apply `database/postgres_schema.sql`
3. Server switches to the Postgres driver automatically

---

## Safety & compliance

| Principle | Practice |
|-----------|----------|
| **No diagnosis** | Wellness support only |
| **No med changes** | Reminders repeat user-entered instructions only |
| **Red flags** | Escalate to urgent care (e.g. dial 112 in India) |
| **Privacy** | Consent, export, delete; partners never see individual health records |
| **Honest integrations** | Never imply a service is connected when it is not |

> This software is for **general fitness and wellness**.  
> It is **not** a medical device, clinician, or emergency service.  
> Seek professional care for medical concerns.

---

## Tech stack

| Layer | Choices |
|-------|---------|
| **Runtime** | Node.js 20+ |
| **API** | Express |
| **Data** | SQLite (`better-sqlite3`) · PostgreSQL |
| **AI** | Gemini (optional) + deterministic fallbacks |
| **Comms** | SMTP (email) · Twilio (SMS) — optional |
| **Frontend** | Vanilla HTML / CSS / JS · Web Speech API |
| **Security** | JWT · CSP · consent audit · least-privilege admin |

---

## Roadmap (product intent)

```text
  [1] Core experience     AI guidance · plans · OVULA · health journey
        │
  [2] Strengthen          Auth depth · reminders reliability · tests · moderation
        │
  [3] Scale               Wearables · partners · trainer workflows · premium
```

---

## Team & license

Built as a **personalized, safety-aware AI wellness platform** — India-first, internationalization-ready.

Repository: [github.com/saksham17-tech/VYORA](https://github.com/saksham17-tech/VYORA)

---

<div align="center">

**VYORA** — *fitness that adapts to you.*

`AI guidance` · `fitness` · `wellness` · `community`

</div>
