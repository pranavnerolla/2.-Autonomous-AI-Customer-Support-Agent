# ResolveAI — Autonomous Customer Support Agent

Production-oriented AI SaaS platform for autonomous customer support, grounded Knowledge Base retrieval (RAG with `pgvector`), ticket management, human handoff escalation, and real-time analytics.

## Architecture

- **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS + Recharts + Supabase Auth (`@supabase/supabase-js`).
- **Backend (`backend/`)**: Python + FastAPI + `psycopg` (PostgreSQL pool) + `pypdf` + multi-provider LLM & embedding client (`OpenAI`, `Google Gemini`, or any `OpenAI-compatible` endpoint).
- **Database (`supabase/migrations/`)**: PostgreSQL + `pgvector` (`vector(1536)` with HNSW cosine similarity index) + Row Level Security policies.

### Security & Integrity Principles
- AI provider API keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) live **only** in `backend/.env` and are never exposed to the frontend bundle.
- Every authenticated API request verifies the Supabase Bearer JWT and scopes all SQL reads/writes to the user's `workspace_id`.
- All dashboard metrics, analytics charts, and ticket lists come directly from PostgreSQL queries — no hardcoded or fabricated numbers.
- If Knowledge Base indexing fails (corrupt PDF, empty file, missing embedding key), the document is marked `failed` with the exact error message.
- If no indexed excerpts satisfy the workspace confidence threshold, the AI refuses to guess, states that it cannot verify the answer, and escalates the ticket to the **Human Handoff Queue**.

---

## 1. Supabase Database & Auth Setup

1. Create a project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in Supabase and run:
   - [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)
3. *(Optional)* To inspect sample demo data via SQL, review [`supabase/migrations/002_seed_demo_data.sql`](supabase/migrations/002_seed_demo_data.sql) — or load clearly labeled `DEMO` records directly inside the app under **Settings -> Knowledge & Demo Data**.
4. In Supabase **Project Settings -> API**, copy:
   - Project URL (`SUPABASE_URL`)
   - `anon` public key (`SUPABASE_ANON_KEY`)
   - `service_role` key (`SUPABASE_SERVICE_ROLE_KEY`, backend only)
5. In Supabase **Project Settings -> Database**, copy the PostgreSQL connection string (`DATABASE_URL`).

---

## 2. Backend Setup (`backend/`)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env`:
```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
DATABASE_URL=postgresql://postgres:your-password@db.your-project-ref.supabase.co:5432/postgres

# Configure at least one AI provider for embeddings + grounded chat:
OPENAI_API_KEY=sk-...
# or
GEMINI_API_KEY=...
```

Start the FastAPI server:
```bash
uvicorn app.main:app --reload --port 8000
```

Run backend unit & API tests:
```bash
pytest -v
```

---

## 3. Frontend Setup (`frontend/`)

```bash
cd frontend
npm install
cp .env.example .env
```

Edit `frontend/.env`:
```env
VITE_API_BASE_URL=
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Start Vite dev server:
```bash
npm run dev
```

Build production bundle:
```bash
npm run build
```

---

## 4. Using the Application

1. Sign up at `http://localhost:5173/signup` (a personal business workspace and default support categories are bootstrapped automatically).
2. Open **Knowledge Base** and upload `.pdf`, `.txt`, or `.md` product/policy documents. Test vector search directly in the **Test Vector Retrieval** panel.
3. Open **Public Support Chat** from the sidebar (`/chat/<your-workspace-slug>`) to ask questions as a customer:
   - Grounded answers display expandable **Source References** and confidence scores.
   - Unverified or keyword-flagged queries automatically escalate to **Human Handoff**.
4. Manage incoming tickets in **Support Inbox** and escalated conversations in **Human Handoff** (take over, reply, close, reopen, assign priority/status).
5. Track live SQL metrics in **Dashboard** and **Analytics**, and tune thresholds/prompts/categories in **Settings**.

---

## Deployment Checklist

### Option A: Single-Project Vercel Services Deployment (Recommended)
The repository includes a root [`vercel.json`](vercel.json) configuring `backend` (FastAPI) and `frontend` (Vite SPA) as Vercel Services under one domain, plus [`frontend/vercel.json`](frontend/vercel.json) for SPA client-side route fallbacks.
1. Test locally with `vercel dev` from the repository root.
2. Add environment variables in your Vercel Project Settings (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `OPENAI_API_KEY` or `GEMINI_API_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Leave `VITE_API_BASE_URL` unset so `/api/*` requests route on the same domain.
3. Ensure Supabase Auth **Redirect URLs** include your deployed `/login` and `/dashboard` origins.

### Option B: Separate Hosting
- Deploy `backend/` to Render, Fly.io, Railway, or Cloud Run with `uvicorn app.main:app --host 0.0.0.0 --port $PORT` and set `CORS_ORIGINS`.
- Deploy `frontend/` (`npm run build` -> `dist/`) to Vercel, Netlify, or Cloudflare Pages with `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
