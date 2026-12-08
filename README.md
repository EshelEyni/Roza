# Roza

Roza is a web app for writing and organizing books, keeping reading reviews, and collecting references. It combines a rich text writing workspace with structured book planning and supports English and Hebrew, including right-to-left layouts.

[![Roza demo video: the Reading Room](https://res.cloudinary.com/dng9sfzqt/video/upload/so_3,w_1200/v1796226681/Roza_Reading_Room_kpbqnb.jpg)](https://res.cloudinary.com/dng9sfzqt/video/upload/v1796226681/Roza_Reading_Room_kpbqnb.mp4)

*Click the image to watch the demo video.*

## Contents

- [Features](#features)
- [Technology](#technology)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment configuration](#environment-configuration)
- [Running locally](#running-locally)
- [Using the app](#using-the-app)
- [Development commands](#development-commands)
- [Testing](#testing)
- [Production build](#production-build)
- [Docker](#docker)
- [Application routes and API](#application-routes-and-api)
- [Development guide](#development-guide)
- [Troubleshooting](#troubleshooting)
- [License](#license)

## Features

### Book writing and organization

- Create and edit books with chapters, characters, themes, plotlines, and notes.
- Write chapter text and descriptions in a Slate rich text editor.
- Format text with bold, italic, underline, headings, quotations, lists, and alignment.
- Read chapters in a dedicated reading mode and download individual chapters as PDFs.
- Search and sort the book collection, and archive books and their content.

### Reviews and references

- Create separate book review collections with review entries, references, and structure notes.
- Record reference text, page information, and uploaded images.
- Reorder supported lists through drag and drop, and collapse longer entries.
- Search, sort, and archive review collections.

### Accounts and interface

- Sign up, log in, log out, edit profile details, and change passwords.
- Authenticate with JWTs and an HTTP-only login cookie.
- Use English or Hebrew; Hebrew switches the document to a right-to-left layout.
- Restore the last visited page for a signed-in user.
- Install the production app as a PWA in supported browsers. The service worker caches static assets and uses network-first API caching; this does not provide offline editing or synchronization.

## Technology

| Area | Technologies |
| --- | --- |
| Frontend | React 18, TypeScript, Vite 5, React Router 6 |
| Data and forms | TanStack Query, Axios, React Hook Form |
| Editing and exports | Slate, dnd-kit, jsPDF |
| Styling and translation | Tailwind CSS, Sass, i18next |
| Backend | Node.js, Express 4, TypeScript |
| Database | MongoDB with Mongoose |
| Authentication | JSON Web Tokens, bcryptjs, cookies |
| Image uploads | Cloudinary |
| Testing | Jest, ts-jest, Supertest; frontend Cloudinary test source also exists |
| Packaging | Vite PWA plugin, Docker multi-stage build |

## Project structure

```text
Roza/
├── backend/
│   ├── src/
│   │   ├── controllers/       # Request handlers
│   │   ├── middlewares/       # Authentication, sanitization, logging
│   │   ├── models/            # Mongoose models and schemas
│   │   ├── routers/           # API routes
│   │   ├── services/          # Business logic and test helpers
│   │   ├── app.ts            # Express setup
│   │   └── server.ts         # Database connection and HTTP listener
│   ├── .env                  # Backend environment (not committed)
│   ├── jest.config.ts
│   └── package.json
├── frontend/
│   ├── public/locales/        # English and Hebrew translations
│   ├── src/
│   │   ├── components/        # Shared UI and rich text editor
│   │   ├── contexts/          # Page and entity state
│   │   ├── hooks/             # Query/mutation hooks and UI hooks
│   │   ├── pages/             # Screens
│   │   ├── services/          # API clients, uploads, PDF generation
│   │   ├── styles/
│   │   └── routes.ts          # Frontend route definitions
│   ├── vite.config.ts         # Vite and PWA configuration
│   └── package.json
├── shared/
│   ├── types/                 # Shared entity and response types
│   ├── services/
│   └── tsconfig.json
├── .env                       # Root environment (not committed)
├── Dockerfile                 # Full application build
└── package.json               # Development orchestration
```

## Prerequisites

- Node.js and npm. The repository does not pin a Node.js version with an `engines` field or version file; use a version compatible with the dependencies.
- A running MongoDB instance, either local or hosted, with access credentials if required.
- Git to clone the repository.
- VS Code with the `code` command on PATH if using the root `npm run dev` shortcut.
- Docker only if using the container workflow.

The existing backend npm scripts use Windows `set` syntax, except `prod-linux`. Windows PowerShell instructions are provided below; a Unix development alternative is included.

## Installation

Clone the repository and install the three sets of dependencies. The folders are separate packages; a root install alone does not install the frontend or backend.

```powershell
git clone https://github.com/EshelEyni/Roza.git
cd Roza
npm install
npm --prefix backend install
npm --prefix frontend install
```

For the existing checkout on this PC, start with `cd C:\dev\Roza` and run the install commands. The `shared` directory has no separate package installation step.

## Environment configuration

The [backend environment template](backend/.env.example) includes local demo database names, a demo user ID and a demo login secret. API keys are intentionally blank. Replace the demo secret and user ID before using your account.

For a fresh local setup, copy the backend template (skip this if `backend/.env` already exists):

```powershell
Copy-Item backend/.env.example backend/.env
```

The backend calls `dotenv.config()` without an explicit path, so it reads `.env` from its working directory. `npm run dev` and `npm --prefix backend run dev` launch it from `backend/` and load `backend/.env`. For local Docker runs, pass `--env-file backend/.env`. Existing process and container environment variables take precedence.

| Settings | Purpose |
| --- | --- |
| `DB_URL`, `DEV_DB_NAME`, `PROD_DB_NAME` | Application MongoDB connection and database names. |
| `LOCAL_DB_URL`, `TEST_DB_NAME` | Dedicated test databases; tests may delete their contents. |
| `JWT_SECRET_CODE`, `JWT_EXPIRATION_TIME` | Login token signing secret and lifetime. Replace the public demo secret. |
| `NODE_ENV` | Runtime mode. Existing npm scripts supply it automatically. |
| `OPENAI_API_KEY`, `READER_AI_MODEL` | Optional Reader AI chat key and legacy model default; per-user settings can override the model. |
| `READER_AUDIOBOOK_ENABLED`, `READER_AUDIOBOOK_MODEL` | Optional OpenAI narration flag and server-selected model. Disabled in the examples. |
| `READER_AUDIOBOOK_WORD_TIMINGS` | Defaults to `true`: adds a timestamp transcription pass for word highlighting (about $0.006/audio minute). Set `false` for passage-only highlighting. Temporary `whisper-1` support retires February 26, 2027; see the audiobook documentation. |
| `READER_AUDIOBOOK_OPENAI_API_KEY` | Optional dedicated narration key; empty means reuse `OPENAI_API_KEY`. |
| `GOOGLE_TRANSLATE_API_KEY` | Optional Google Cloud Translation Basic v2 dictionary fallback. |

To enable OpenAI narration, configure a real backend API key, set `READER_AUDIOBOOK_ENABLED=true`, restart the local backend, and reopen Audiobook Mode. System voices need no API key. See [Audiobook setup and limitations](docs/reader-tts-mvp.md).

The backend port is fixed at `3030`; there is no `PORT` setting. The frontend has no custom environment variables and needs no `.env`. Both real `.env` files are ignored by Git and excluded from the root Docker build context. Keep real credentials out of the example files and browser code. AWS deployment repository variables and server deployment configuration are separate from the application's dotenv settings.

### Cloudinary configuration

Image uploads use the cloud name and upload preset defined in `frontend/src/services/cloudinary/cloudinaryService.ts`. These are currently hardcoded, rather than read from environment variables. To use your own Cloudinary account, configure an appropriate unsigned upload preset and update those two settings. Do not put a Cloudinary API secret in browser code.

## Running locally

Ensure MongoDB is available and `backend/.env` is configured.

### Start frontend and backend separately

From the repository root, use two terminals:

```powershell
# Terminal 1: backend
npm --prefix backend run dev
```

```powershell
# Terminal 2: frontend
npm --prefix frontend run dev
```

Open `http://localhost:5173`. The backend listens at `http://localhost:3030`, with API routes under `/api/`. The backend uses nodemon to reload TypeScript changes, and Vite provides frontend hot reload.

Use `localhost` consistently: the development frontend API client explicitly calls `http://localhost:3030/api/`. The backend permits the configured development origins, including `http://localhost:5173`. If Vite chooses a different port because 5173 is occupied, free that port or update the backend CORS configuration.

### Start with the root shortcut

```powershell
npm run dev
```

This runs frontend and backend concurrently and opens VS Code windows for the backend, frontend, and translation directory. It requires the `code` command on PATH. Use the separate terminal commands if you do not want those editor windows.

### Unix backend development alternative

The Windows backend `dev` script is not portable to Unix shells. From `backend/`, use:

```bash
NODE_ENV=development npx nodemon
```

Run the frontend with `npm run dev` from `frontend/` in another terminal.

## Using the app

1. Open the home page and create an account, or log in with an existing account.
2. Open **Books** to create a writing project. Add chapters and supporting characters, themes, plotlines, or notes.
3. Edit rich text, switch to reading mode, or open a chapter to download its PDF.
4. Open **Reviews** to create a review collection. Add review text, references with page information, images, and structure notes.
5. On **Home**, select the settings button next to your name. The **Account** dialog shows your details. It also lets you edit them, change your language or password, and log out.

No seeded account is documented in the repository. Create an account through the signup form for a fresh database.

## Development commands

Run each command in the directory shown.

| Directory | Command | Purpose |
| --- | --- | --- |
| Root | `npm run dev` | Start the backend and frontend dev servers together. |
| Root | `npm run dev:backend` | Start only the backend dev server (nodemon + ts-node). |
| Root | `npm run dev:frontend` | Start only the frontend dev server. |
| Root | `npm run desktop:dev` | Open the desktop app from source against the local backend. Starts the backend if it isn't running. |
| Root | `npm run desktop:build` | Build the desktop app for this computer and open the new build. |
| Root | `npm run docker:publish` | Build the Docker image and push it to Docker Hub as `esheleyni/roza:latest`. Does not deploy. |
| Root | `npm run deploy:roza` | **Production.** Start the GitHub deploy workflow: AWS pulls the latest image and restarts Roza. |
| Root | `npm run deploy:watch` | Follow the latest GitHub Actions run in the terminal. |
| Root | `npm run deploy:all` | **Production.** `docker:publish`, then the GitHub deploy workflow. Waits for it and shows a Windows alert. |
| Root | `npm run deploy:local` | **Production.** `desktop:build`, `docker:publish`, then redeploy AWS over SSH from this computer. |
| Root | `npm run deploy:local:restart` | **Production.** Only the last step of `deploy:local`: AWS pulls the latest image and restarts Roza over SSH. |
| Root | `npm run gi` | Install npm packages in `backend` and `frontend`. |
| Frontend | `npm run build` | Type-check and build to `frontend/dist/`. |
| Frontend | `npm run lint` | Run ESLint. |
| Frontend | `npm run preview` | Preview a built frontend; this does not start the backend. |
| Backend | `npm run build` | Compile TypeScript to `backend/build/`. |
| Backend | `npm run server:main` | Start the explicit nodemon/ts-node development command. |
| Backend | `npm test` | Run Jest in watch mode, serially, with open handle detection. |
| Backend | `npm run prod` | Run compiled backend in production mode on Windows. |
| Backend | `npm run prod-linux` | Run compiled backend in production mode on Unix. |

The backend also defines `data-manipulation`, but its target `data/manipulation.ts` is not present in the checked-in source and should not be treated as a setup or seed command.

## Testing

Backend tests live alongside the services, models, middleware, controllers, and routers they cover. Some tests connect to MongoDB and delete collection contents during cleanup. Point test settings at a dedicated disposable database, never a development or production database containing real data.

The test helper requires `DB_URL`, `LOCAL_DB_URL`, and `TEST_DB_NAME`, even when using its default local connection. Local tests connect directly to `LOCAL_DB_URL`, so the database name in that URL determines which local database is used. Remote helper connections use `DB_URL` with `TEST_DB_NAME`.

```powershell
# From the repository root: one complete backend run
npm --prefix backend test -- --watchAll=false

# Include coverage
npm --prefix backend test -- --watchAll=false --coverage

# Frontend lint
npm --prefix frontend run lint
```

On Unix, run `NODE_ENV=test npx jest --runInBand --detectOpenHandles` from `backend/`, because the npm test script uses Windows syntax.

The frontend contains a Cloudinary test file but has no configured `test` script. There is no root-wide test command. These instructions describe existing commands; they do not imply that a fresh installation has passed all checks.

## Production build

Production Express serves frontend files from `backend/build/public/`, while Vite emits to `frontend/dist/`. Build the shared TypeScript project first and copy the frontend output into the backend static directory.

From the repository root on Windows PowerShell:

```powershell
# Use the backend's installed TypeScript compiler for shared types
.\backend\node_modules\.bin\tsc.cmd -b shared
npm --prefix backend run build
npm --prefix frontend run build
New-Item -ItemType Directory -Force backend/build/public
Copy-Item -Path frontend/dist/* -Destination backend/build/public -Recurse -Force
npm --prefix backend run prod
```

Use a clean output directory for a release so stale assets from earlier builds are not retained. The commands above copy new assets but do not remove old ones.

The production server serves both the UI and `/api/` on port 3030. The frontend uses relative `/api/` requests in production. Configure `PROD_DB_NAME` and production credentials before starting it. Production login cookies use the `secure` flag, so serve the deployed app through HTTPS, commonly using a reverse proxy.

`vite preview` is a frontend preview server, not the full production deployment. Production service worker and API behavior should be checked through the assembled application.

## Docker

For manually triggered GitHub Actions redeployment of the existing Docker Hub image to AWS EC2, follow [the deployment setup guide](docs/manual-deployment.md).

The root `Dockerfile` builds the frontend and backend and copies frontend assets into the final server image. Run from the repository root:

```powershell
docker build -t roza .
docker run --rm --name roza -p 3030:3030 --env-file backend/.env roza
```

The image starts the backend with `NODE_ENV=production`; it uses `PROD_DB_NAME`. Supply production-appropriate environment values at runtime. MongoDB is external to the image; there is no checked-in Compose setup. Inside a container, `127.0.0.1` refers to that container. With Docker Desktop, a host MongoDB service can typically be reached through `host.docker.internal`, subject to its network settings.

The root Dockerfile uses a floating Node image tag and performs dependency installation during the build. Validate the image build and runtime before release. The separate `backend/Dockerfile` is not the full application workflow described here.

## Application routes and API

### Browser routes

| Route | Screen |
| --- | --- |
| `/home` | Home, login, and signup. When signed in, Home shows your name, writing totals, and the Account dialog. |
| `/profile` | Old Profile address. It redirects to `/home`. |
| `/books` | Book collection. |
| `/book/:id/:dataItemType?/:dataItemId?` | Book or individual content details. |
| `/book-edit/:id/:dataItemType?/:dataItemId?` | Book and content editor. |
| `/reviews` | Review collections. |
| `/review/:id` | Review collection details. |
| `/review-edit/:id` | Review collection editor. |

The root browser route redirects to `/home`. All listed screens except `/home` use the frontend authentication guard. Unknown routes render a page-not-found screen.

### API overview

| Base path | Main operations |
| --- | --- |
| `/api/auth` | Login, signup, logout, token login, profile update, password update, and token-based password reset route. |
| `/api/user` | User lookup, current-user updates/removal, and admin user management. |
| `/api/book` | List, retrieve, create, and update books. |
| `/api/book-review` | List, retrieve, create, and update review collections. |

### Claude connector

`/mcp` is an MCP server for Claude's custom connectors. From any Claude app, Claude can work on your Dev Board and Staging Room: tickets, attachments, staged projects and chapters. It cannot reach the live books, users or anything else, and it cannot permanently delete anything. Staged changes reach the live books only when you push them in the Staging Room. Sign-in uses OAuth with a connector passphrase. The connector is off unless `MCP_DB_URL`, `MCP_PUBLIC_URL`, `MCP_TOKEN_SECRET`, `MCP_PASSPHRASE` and `MCP_OWNER_USER_ID` are set. See [docs/claude-connector.md](docs/claude-connector.md) for setup, the MongoDB user it needs, and how to rotate its keys.

Book and review updates use `PATCH /:id`. Archiving is represented by entity fields rather than dedicated delete routes. Consult `backend/src/routers/` and controllers for exact payloads and access checks; a frontend route guard does not establish API authorization. Responses use shared JSend-style response types in `shared/types/system.ts`.

## Development guide

- **Add a page:** create the page in `frontend/src/pages/`, then register it in `frontend/src/routes.ts`. Choose `authRequired` and a context provider if needed. Update navigation in `frontend/src/components/App/AppHeader.tsx` when the page needs a menu entry.
- **Add server behavior:** define routes, controllers, services, and models under their corresponding backend folders. Mount a new router in `backend/src/app.ts` and apply the required access checks.
- **Share data contracts:** update `shared/types/` when frontend and backend entity or response shapes change.
- **Add translations:** update both `frontend/public/locales/en/translation.json` and `frontend/public/locales/he/translation.json`. Check both layout directions.
- **Change API connectivity:** development and production base URLs are defined in `frontend/src/services/httpService.ts`; allowed development origins are in `backend/src/app.ts`.
- **Change caching:** edit `frontend/vite.config.ts`. API caching currently uses a network-first strategy with a 10-second timeout and a one-day maximum cache age. Consider account changes and sensitive responses when modifying this behavior.
- **Validate changes:** run the relevant backend tests, frontend lint, and affected builds. Check the user flow manually for UI changes.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `DB_URL URL is not defined` | Ensure `backend/.env` exists, has a nonempty `DB_URL`, and the backend starts from `backend/`. Restart after changing env files. |
| MongoDB connection fails | Check the URL, credentials, database service, network access rules, and selected database name. |
| Login or token errors | Set `JWT_SECRET_CODE` and a valid `JWT_EXPIRATION_TIME`. Changing the signing secret invalidates existing tokens. |
| `code` command is missing | Use the separate startup commands or add VS Code's CLI to PATH. |
| Frontend API/CORS errors | Ensure the backend runs on 3030 and the browser uses `http://localhost:5173`. Check the configured CORS origins. |
| Production UI is missing | Build the frontend and copy `frontend/dist/` into `backend/build/public/`. Start the server from `backend/`. |
| Production login does not persist over HTTP | Production cookies require HTTPS. |
| Image uploads fail | Check the Cloudinary cloud name, unsigned upload preset, and browser network response. |
| Tests affect unexpected data | Stop the tests and check the database name in `LOCAL_DB_URL` and remote test settings. |
| Old UI appears after a deployment | Check the browser service worker and cached assets; reload or clear the site's service worker/cache during diagnosis. |
| Shared project output is missing during a build | Compile `shared/` using the backend TypeScript compiler before building the backend. |

## License

The backend package declares `ISC`, but the repository does not include a standalone license file defining terms for the entire application. Confirm the intended repository-wide license with the owner before redistribution.

## EPUB Reader preview

The private Reader library supports DRM-free reflowable EPUBs up to 25 MiB. Files are stored in MongoDB GridFS; no S3 credentials or AI API key are required for upload and reading.

The Reader is available to signed-in administrators. The backend checks the current account role and enforces file and reading-state ownership. See [Feature access](docs/feature-access.md).

Open **Reader** to upload an EPUB, then open a library card to read. The reader supports contents navigation, page buttons/arrow keys, continuous scrolling, text size, fonts, spacing, width, page colors, and fullscreen. Reading location and settings save to the database; an unsynced indicator offers retry, with browser-local recovery for pending changes. Original uploads and sanitized reading copies are kept private. Hebrew dictionary lookup, automatic vocabulary saves, and AI book chat are available. Details are below.

Use the reader search button to find words or phrases across the book. The search panel shows the total number of matches and loads excerpts in batches of 25 as you scroll. Selecting a result opens and highlights its exact text location. Where the EPUB supplies published page numbers, those are shown; otherwise results use stable book locations and chapter names.

Drag the footer progress thumb to jump through the book, or focus it and use the arrow keys, Home, or End. Seeking becomes available after the book location map is ready, works in both reading modes, and saves the resulting reading position.

See [the Reader PRD](docs/epub-reader-prd.md) for the complete product scope.

### Reader AI chat

Open the **Book chat** button in the reader toolbar for a general question. To discuss a passage, select up to 20,000 characters and choose **Ask AI**. The right-side panel keeps the passage visible, supports English and Hebrew questions, and lets you create, reopen, and delete saved conversations for that book. With a selection attached, Send and Enter also work with an empty question: the selected text is submitted as-is and the saved custom instructions decide the task and language. An entirely empty message with no selected text remains blocked. Press Enter to send or Shift+Enter for a new line. No AI request is made until you send a question.

Add the following server-only keys to `backend/.env` and restart the backend:

```dotenv
OPENAI_API_KEY=your-openai-api-key
READER_AI_MODEL=gpt-4.1-mini
```

`OPENAI_API_KEY` requires an API project with billing and access to the chosen model. `READER_AI_MODEL` is optional and defaults to `gpt-4.1-mini`; choose a model compatible with the OpenAI Responses API and the configured output limit. These variables are never sent to the frontend. Use Node.js 20 or later for the backend's built-in `fetch` implementation. The Reader role gate applies to every chat endpoint. See [Feature access](docs/feature-access.md).

The backend resolves exact passages from the user's sanitized EPUB in GridFS. Limits are centralized in `backend/src/services/reader/readerAiConfig.ts`: 10,000 question characters, 20,000 selected-passage characters, 8,000 custom-instruction characters, up to eight retrieved excerpts totaling 16,000 characters, and four–six recent completed question/answer pairs within an 80,000-byte serialized UTF-8 budget. A persistent rolling summary carries older discussion. Up to two older relevant pairs can be recalled with exact wording within a separate 16,000-byte budget. These are conservative byte/character limits, not exact token counts; the combined serialized instructions/input are limited to 240,000 UTF-8 bytes before a provider call. Limits are ceilings, not targets to fill. There are no embedding API calls. Once the unsummarized tail exceeds six pairs, one summary call compacts the older part and normally leaves four pairs in full. This allows the next two requests to reuse the summary; the following update adds only newly aged turns. Summaries use the selected model, with a 45-second deadline, 1,800 output tokens for mini / 6,000 combined reasoning-output tokens for GPT-6, and a 6,000-character saved-summary ceiling (the prompt targets 4,000). They therefore incur additional API usage only when updated. Legacy long chats are compacted in bounded batches, at most one summary call per request; uncovered history remains visibly disclosed. Large source turns can reduce batching efficiency.

A summary is reused only when its source IDs and content hashes match the eligible chronological prefix, the selected model is unchanged, and spoiler permission matches. Backtracking, source corrections, earlier-turn retries and spoiler/model changes invalidate incompatible summaries. Summaries are saved under the conversation lock before generating the answer, and the lease is renewed. If summary generation fails, a compatible existing summary and recent messages are used; the UI reports the fallback. The full original transcript is never replaced, and exact quotations can be recalled from saved turns. Summary text is internal memory, not edition evidence or instructions.

Each new turn stores its selected passage and retrieved excerpts, and eligible historical pairs replay this evidence alongside the original question/answer roles. Earlier failed-turn retries do not see later answers. Retrieval uses the current question plus two eligible recent turns to resolve follow-up topics. Sources beyond the current spoiler boundary are excluded. If some completed turns cannot be included, the chat displays a context-limit/spoiler notice while retaining the full saved transcript. General literary knowledge is allowed but must be distinguished from edition-specific evidence; the prompt explicitly supports long sentence structure, references, imagery, irony and translation nuance. The full EPUB is never sent to OpenAI. Provider response storage stays disabled (`store: false`); conversations remain in MongoDB's `reader_conversations` collection.

Selecting a passage and choosing **Ask AI** from the lookup opens a new chat for that passage. Follow-ups typed in that chat retain its history; **New chat** also starts a separate conversation. Each turn exposes its attached passage in the transcript. Quoted book text is displayed once in its original user turn, with a distinct source label and optional authored question below it. Before sending, the selection is shown as a draft beside the composer. Follow-ups link back to the original source instead of repeating it. Long quotations expand in place using the conversation scrollbar; exact legacy copies of the quote are suppressed only in the view. Stored passages, questions, and API payloads are unchanged. The browser stores only the active conversation ID, scoped by account and book, so reloading can reopen it from the authenticated server endpoint. Browser storage is optional; saved chats remain available when it is blocked. Existing historical turns without passage snapshots continue to work, but those old snapshots cannot be reconstructed retroactively.

By default, retrieved context stops at the current visible reading position, even after going back to an earlier chapter. Prior answers from later positions or spoiler-enabled turns are omitted from the AI history when spoilers are off. **Allow spoilers in this conversation**, or an explicit phrase such as “I don't care about spoilers,” enables later context for that conversation. The checkbox can turn permission off again. Saved messages remain visible, and spoiler avoidance from a model's prior knowledge is best effort.

Questions are limited to 20 per user per 10 minutes and 100 turns per conversation. An 8 MiB serialized transcript guard prevents oversized MongoDB documents; the original conversation stays saved if it reaches the guard. Retries reuse a request ID, completed answers are returned without a second provider call, and only one generation per conversation can run at a time. Provider failures are shown with a retry action. If a process stops during generation, retry after the three-minute generation lease expires. The UI does not stream partial responses; answers are displayed after they have been saved.

Chat endpoints under `/api/reader/:id/conversations`:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | List 20 conversation summaries; use `?before=<id>` for the next page |
| POST | `/` | Create a conversation; optional `passageCfi` resolves a selected passage |
| GET | `/:conversationId` | Reopen saved turns |
| DELETE | `/:conversationId` | Delete a conversation after its active generation finishes |
| POST | `/:conversationId/messages` | Send/retry with `requestId`, `question`, `currentCfi`, and `spoilersAllowed` |

Targeted backend checks (from `backend/`):

```powershell
npx jest --runInBand --watchAll=false --runTestsByPath src/routers/reader/readerChatRouter.test.ts src/routers/reader/readerRouter.test.ts src/services/reader/readerContextService.test.ts src/services/reader/readerAiService.test.ts src/services/reader/epubService.test.ts
```

#### Customize the reading companion

Choose the AI model under **Book chat → AI settings → AI model**, then save. The choice is stored per user and applies to future answers across all books/chats. Explicit choices override `READER_AI_MODEL`; **Server default** (also used for existing accounts) retains the environment setting or `gpt-4.1-mini`. Allowed choices are `gpt-4.1-mini`, `gpt-6-luna`, `gpt-6.1-terra`, `gpt-6.1-sol`, and `gpt-6-astra`. The API project must have access; model access errors do not silently switch models. GPT-6 choices use low reasoning and a 12,000-token combined reasoning/output cap; mini allows up to 4,000 output tokens. The provider timeout is 120 seconds, with a 180-second conversation lease, and saved answers allow up to 48,000 characters. API credentials remain backend-only.

Open **Book chat → AI settings** (the gear next to Saved chats). Configure answer length (**Short**, **Standard**, or **Detailed**), simple language, and up to 8,000 characters of custom instructions/skill preferences. Click **Save settings** to apply them to future answers across your account's books and conversations. Settings persist in MongoDB's `reader_ai_settings` collection. New accounts and Reset use Standard, which adapts depth to the question without a fixed paragraph limit. Existing saved Short/Standard/Detailed preferences remain intact. Reset restores the form; click Save to persist it.

The default asks for a direct answer in 2–4 short sentences, ideally under 80 words, using simple everyday language. A question that explicitly asks for more detail can receive a longer answer. Custom instructions affect explanation style while book-grounding, question-language, and spoiler rules continue to apply. Existing answers are unchanged. The private settings endpoints are `GET /api/reader/ai-settings` and `PATCH /api/reader/ai-settings`; ownership comes from the signed-in user, never a client-supplied user ID.

### Hebrew dictionary and vocabulary

Select one English word in the reading text, then choose **Look up in Hebrew** from the compact selection menu. The dictionary card shows the English word, Hebrew meanings and a pronunciation button. Expand **More meanings, explanations & examples** for the information available in the dataset. Press Escape, use the close button, or click back in the book to dismiss it.

Lookups use bundled Wiktionary data as the primary source and Princeton WordNet 3.0 / Hebrew WordNet as a fallback: 17,558 supported English headwords in total, plus attested inflected forms. Source attribution, licenses and the snapshot checksum are retained. Coverage is still incomplete: some words and literary senses have no Hebrew translation. With GOOGLE_TRANSLATE_API_KEY configured in backend/.env, missing local entries fall back to Google Translate. Without a key, missing words are reported and not saved. Meanings are dictionary senses, not automatic context-specific translations. Pronunciation uses the browser's speech synthesis and an installed English voice; an unavailable-voice message appears when speech cannot be provided. Local lookup needs no API key; the optional Google fallback needs GOOGLE_TRANSLATE_API_KEY.

Each successful deliberate lookup saves a private vocabulary entry in MongoDB. Entries are grouped by normalized English headword and retain the observed forms, book IDs, dictionary senses, first/last lookup dates and lookup count. Lookup events retain the book and selected EPUB CFI. Attested irregular forms and verified regular stems can share a headword. Request IDs make retries idempotent; expanding details and playing pronunciation do not increase the count. Vocabulary browsing, export and AI chat remain future steps.

Dictionary assets and full third-party notices live in `backend/dictionary/`; see its [source and rebuilding notes](backend/dictionary/README.md). Keep that directory alongside `backend/build/` in deployments. The production Docker image copies it automatically. The dictionary is loaded once by the backend, and the browser receives only the requested entry. Restart the backend after replacing the dataset.

You can also choose **Translate with Google** inside a dictionary card even when the local dictionary has a result. This explicitly requests Google, retains the local result if the request fails, and uses the same canonical vocabulary word for inflections. An explicit lookup counts as another successful lookup; retrying it does not count twice. Cached Google results may be reused.

### Google Translate fallback setup

When the local dictionaries have no Hebrew entry, Roza can use **Google Translate** through the [Cloud Translation API](https://cloud.google.com/translate). The backend uses Cloud Translation Basic v2 with the standard NMT model. It sends only the normalized selected English word, never the EPUB, paragraph or reading position.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Link a billing account to that project. Billing must be enabled even when usage stays within Google's monthly free credit.
3. Open **APIs & Services → Library**, search for **Cloud Translation API**, and enable it.
4. Open **APIs & Services → Credentials → Create credentials → API key**.
5. Edit the key. Under **API restrictions**, choose **Restrict key** and select **Cloud Translation API**. This is a backend key: use server public-IP restrictions where practical, rather than browser HTTP-referrer restrictions. For local development, a changing public IP may make an IP restriction impractical; keep the API restriction enabled.
6. Put the key in `backend/.env`:

```dotenv
GOOGLE_TRANSLATE_API_KEY=your-google-cloud-api-key
```

7. Restart the backend. There is no frontend env setting, and the key must not be put in a `VITE_` variable or browser code.

`backend/.env` is ignored by Git. An empty or missing key disables the Google fallback without affecting local dictionaries.

The backend authenticates using the `x-goog-api-key` header, not a URL parameter. Source/target are explicitly `en`/`he`; the API returns one automatic translation rather than dictionary definitions, alternative senses or examples. The reader labels it as automatic, displays Google's official linked attribution badge, and keeps English pronunciation available.

Successful translations are saved to the user's vocabulary with the Google source marker. Existing counters and idempotent request IDs still apply. In-memory caching reuses successful translations for 24 hours, missing translations for 10 minutes, and shares concurrent requests for the same word. The cache holds at most 500 entries and is reset when the backend restarts. Results from different API keys do not share a cache entry. Google errors and timeouts are not cached or recorded as successful lookups.

Google's standard NMT pricing currently includes a monthly $10 credit equivalent to the first 500,000 characters, then $20 per million characters. Check [current pricing](https://cloud.google.com/products/translate/pricing), and configure usage quotas in the Cloud Console for your desired spending limit.

Troubleshooting: a provider 403 generally means the key, key restrictions, enabled API or billing needs checking; 429 indicates a quota/rate issue. Network and timeout failures return a retryable error. A result with no Hebrew text is treated as missing rather than saved as a translation.

See Google's [setup guide](https://docs.cloud.google.com/translate/docs/setup), [API-key authentication](https://docs.cloud.google.com/translate/docs/authentication), [v2 reference](https://docs.cloud.google.com/translate/docs/reference/rest/v2/translate), and [attribution requirements](https://docs.cloud.google.com/translate/attribution).
