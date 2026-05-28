# Chapel

> A sanctuary for the things that moved you.

Chapel is a personal commonplace book reimagined as a living constellation. You light a node for each work of art that stays with you — a book, a poem, a painting, a song, a film, a quote — and the app weaves those nodes into a graph of shared themes, shapes, lineages, and times.

Where most reading apps end at the list, Chapel begins. The same library can be rendered eight different ways: as a force-directed map, as a daily "window" of a single seed word, as a side-by-side jigsaw of works that fit together, as an ancestry tree of influences, as a chronological span across centuries, or stitched into a "living essay" you write with `@`-mentions of your own collection.

## What it does

### Capture

- **Light a node** — add a work by title, by URL, by drag-and-drop image, or in bulk from a spreadsheet.
- **Fleshing out** — Claude reads sparse entries and auto-fills author, year, cover art, medium, movement, tags, and themes from public sources (Open Library, Google Books, TMDB, Wikipedia, and image search).
- **Identify an artwork** — point your camera at a painting; Claude Vision returns title, artist, year, movement, and period.
- **Import** — bulk-load CSVs / XLSX files, or pull articles from a URL with metadata extraction.

### See

- **Chapel** — the library, filterable by type (book / poem / artwork / song / film / TV / article / quote).
- **Shelf** — a clean visual shelf of covers.
- **Gallery** — full-bleed image grid for the artworks.
- **Constellation** — a force-directed graph where works are connected by shared keywords, with edge weight scaled to overlap depth.

### Compose

- **Daily Window** — every morning a new seed word (from a curated pool of colors, feelings, elements, abstractions) is hashed against the date and Claude generates a one-of-one visualization drawing from your library. The previous days are archived; a daily email goes out at 9 AM IST.
- **Visualize** — type any prompt ("solitude in postwar Europe", "the color blue", "letters to a brother") and Claude composes a custom graph of your nodes around that theme. Save the good ones.
- **Pictorial** — a flowing essay-with-images: prose interleaved with sized thumbnails of the works it references.
- **Jigsaw** — Claude lays out works as interlocking puzzle pieces around a theme, edges matched by shared motif.
- **Lineage** — pick a node; Claude generates its ancestry (who influenced this work) and descendants (what this work influenced), highlighting which already live in your library.
- **Span** — a chronological timeline across centuries, with empty year-ranges collapsed.
- **Connect** — a freeform canvas where you arrange nodes spatially and ask Claude to draw threads between them or expand a conversation along a chosen angle.
- **Living Essay** — a TipTap editor where typing `@` summons your nodes inline and `#` summons tags. Publish a read-only view at `/read/:essayId`.

### Share

- Each visualization has an `/embed/...` route that renders bare (no nav, iframe-friendly) for putting Chapel surfaces on a personal site.
- Public essay reading at `/read/:essayId` — the only Chapel surface visible without sign-in.

## Architecture

```
client/   React + Vite SPA, deployed to Firebase Hosting
server/   Firebase Cloud Functions (Node 22, Express) — Anthropic + metadata APIs
          Firestore — nodes, visualizations, essays, conversations, daily archive
          Cloud Storage — uploaded covers and artwork photos
```

The frontend is a single React 18 SPA built with Vite. The backend is an Express app deployed as a single HTTPS Cloud Function, with one extra scheduled function (`dailyVizEmail`, 9 AM Asia/Kolkata) that builds the day's visualization and sends an email summary via Nodemailer.

Authentication is Google sign-in via Firebase Auth. Read access is open; write access is restricted to an allowlist defined in both `client/src/useAuth.js` and `server/middleware/auth.js`. The app is built for a single curator; making it multi-tenant would mean replacing the allowlist with per-user Firestore scopes.

### Key services

| Service | Role |
| --- | --- |
| `services/claude.js` | All Anthropic calls — vision identification, fleshing out, visualization, lineage, jigsaw |
| `services/metadata.js` | Open Library, Google Books, TMDB, Wikipedia lookups |
| `services/feeds.js` | Article extraction from URLs |
| `services/dailyViz.js` | Daily seed-word selection and visualization generation |
| `services/db.js` | Firestore + Firebase Admin helpers |

### Routes (Express)

`/api/nodes`, `/api/search`, `/api/visualizations`, `/api/conversations`, `/api/essays`, `/api/pictorials`, `/api/jigsaws`, `/api/lineages`, `/api/health`

## Running locally

### Prerequisites

- Node 22 (matches the Cloud Functions runtime)
- A Firebase project with Auth (Google provider), Firestore, Storage, and Hosting enabled
- An Anthropic API key
- A TMDB API key (optional — only used for films/TV metadata)

### Setup

```bash
# Install
cd client && npm install
cd ../server && npm install

# Configure secrets
cp server/.env.example server/.env
# fill in ANTHROPIC_API_KEY, TMDB_API_KEY, ADMIN_KEY

# Configure Firebase
# Replace the firebaseConfig in client/src/firebase.js with your own project's
# values (these ship to the browser and are not secret).

# Edit the allowlist
# client/src/useAuth.js + server/middleware/auth.js — add your email
```

### Develop

```bash
# Frontend (Vite, hot reload)
cd client && npm run dev

# Backend (Firebase emulators — functions + Firestore + storage)
cd server && npm run serve
```

### Deploy

```bash
cd client && npm run build
firebase deploy --only hosting       # frontend
firebase deploy --only functions     # backend
```

The scheduled email function requires two Firebase secrets:

```bash
firebase functions:secrets:set EMAIL_USER   # gmail address
firebase functions:secrets:set EMAIL_PASS   # gmail app password
```

## Project structure

```
client/
  src/
    pages/          one component per surface (Library, NodeMap, Visualize, ...)
    components/     NodeCard, CreateNode, BulkCreate, Tour, ...
    api.js          single client-side API module — every server call lives here
    firebase.js     Firebase Web SDK initialization + auth helpers
    useAuth.js      hook that gates write access by email allowlist
    keywordRules.js shared keyword normalization between library and constellation

server/
  index.js          Express app + scheduled email function
  routes/           one router per resource — nodes, visualizations, essays, ...
  services/         claude, metadata, feeds, dailyViz, db
  middleware/auth.js  verifies Firebase ID tokens and enforces write allowlist

firestore.rules     Firestore security rules (auth-gated writes)
storage.rules       Cloud Storage rules
firebase.json       hosting + functions config
```

## Design notes

- **Single curator, public viewers.** The dashboard is built for one person to maintain and many to look at. Anyone can sign in and browse; only the allowlist can write.
- **No on-device storage.** Firestore is the source of truth. Local state is rebuilt from a slim node fetch on each page load.
- **Claude as a composition partner, not a chatbot.** Every model call returns structured JSON the frontend renders directly — there is no chat UI.
- **Each viewing mode is a render of the same nodes.** Adding a new surface is mostly a new page + a new visualization endpoint that returns its own spec.

## License

MIT. Use it, fork it, build your own chapel.
