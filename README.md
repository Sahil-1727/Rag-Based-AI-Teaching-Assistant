# RAG Based AI Teaching Assistant

An AI teaching assistant that answers questions about a video course (Sigma Web Development) and tells you **which video, and which timestamps**, to watch.

It uses **Retrieval-Augmented Generation (RAG)**: instead of letting a language model guess, the app first finds the most relevant parts of the course transcripts, then asks the model to answer using only those parts.

## How it works

```
Videos -> Audio -> Transcript chunks (JSON) -> Embeddings -> ChromaDB
                                                                |
Question -> Embedding -> Top 5 similar chunks <-----------------+
                              |
                              v
                    Prompt + chunks -> LLM -> Answer with video number and timestamps
```

1. **`vidToMp3.py`** converts the course videos to audio files.
2. **`mp3toJson.py`** turns each audio file into a JSON file of transcript chunks, each with a start time, end time and text.
3. **`preprocess_json.py`** creates an embedding for every chunk using `bge-m3` (through Ollama) and stores the chunks, embeddings and metadata (title, video number, timestamps) in a **ChromaDB** vector database.
4. **`process_incoming.py`** takes a question, embeds it with the same model, asks ChromaDB for the 5 closest chunks, and sends them to an LLM. The LLM answers only from those chunks and points you to the right video.

## Tech stack

- React + custom CSS (Coursewise web interface)
- FastAPI (web API and optional single-origin production serving)
- Python
- [Ollama](https://ollama.com): runs `bge-m3` (embeddings) and `llama3.2` (answers) locally
- [ChromaDB](https://www.trychroma.com): vector database (cosine similarity)
- Optional: OpenAI API (`gpt-4o`) as an alternative to `llama3.2`
- pandas, requests

## Local web interface

Coursewise adds a responsive learning workspace, real lesson library, timestamped
transcripts, lesson bookmarks, local conversation history, and answers with source
cards. The original command-line scripts remain available.

All 18 current lessons are mapped to their original CodeWithHarry YouTube videos
in `course_videos.json`. Cards show real thumbnails; opening a lesson provides a
click-to-load video preview and an external YouTube link. Click a transcript
timestamp (or an answer source) to preview that moment. Video playback uses
YouTube's privacy-enhanced embed and requires internet access; the original link
is always available if the video cannot play in an embedded frame. The course
playlist is linked from each lesson. New courses need their own verified mappings;
unknown lesson numbers never get guessed video links.

The interface adapts from compact phones to large desktop screens. Phones use a
navigation drawer, swipeable question suggestions, a single-column lesson library,
and a sticky composer during conversations. Touch controls are enlarged; mobile
inputs use 16px text to avoid automatic zoom. Video sheets scroll on short or
landscape screens. Dialogs contain keyboard focus, the closed mobile menu is inert,
and reduced-motion preferences are respected. Long transcripts initially render
80 excerpts with a “Show more” control; citations reveal their selected excerpt.
Markdown rendering loads only when an answer is displayed, and thumbnails load lazily.

Browser QA covered the desktop workspace, original YouTube playback, and phone
layouts at 390×844 and 320×568 (including navigation, library, and lesson panel).
Physical-device and cross-browser testing is still recommended before publication.

Use Node.js 22+ and Python 3.12. From the project directory:

```bash
bash run-local.sh
```

The first run creates `.venv-web`, installs `requirements-web.txt`, and installs
the React dependencies. Open **http://127.0.0.1:5173**. Stop both servers with
Ctrl+C. If dependencies change later, run `.venv-web/bin/python -m pip install -r
requirements-web.txt` and `npm ci --prefix frontend` again.

For separate terminals:

```bash
python3.12 -m venv .venv-web
.venv-web/bin/python -m pip install -r requirements-web.txt
.venv-web/bin/python -m uvicorn backend.app:app --reload --port 8000
```

```bash
cd frontend
npm ci
npm run dev
```

The lesson library reads existing `jsons/` transcripts, falling back to ChromaDB
when those files are absent. Chat requires the `course_chunks` ChromaDB collection
and Ollama running with `bge-m3` and `llama3.2`. Check connection status in the top
right of the interface. Model errors are shown explicitly; no generated demo
answers are substituted. New transcript files are loaded after restarting the API.

Bookmarked lessons and the 15 most recent conversations are saved in this browser's
local storage. They do not sync between devices. Conversation questions are
independent: prior turns are displayed but are not sent to the model as context.

Optional configuration: copy `.env.example` to `.env` and use `bash run-local.sh`
(or `uvicorn ... --env-file .env`). The default frontend uses Vite's `/api` proxy.
The connection settings dialog supports a separate API address and an optional
workspace access token; the token is held in session storage. Keep model credentials
on the server. If changing the embedding model, rebuild the course index with the
same model; existing vectors are specific to `bge-m3`.

### Optional Gemini answers

Ollama remains the default. To use Gemini for answer generation, copy `.env.example`
to `.env` if you do not have an `.env` file yet, then set these values in it:

```dotenv
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-key-here
GEMINI_MODEL=gemini-3.8-flash
```

Choose a model available to your Google API project from the
[Gemini model catalog](https://ai.google.dev/gemini-api/docs/models). The integration
uses the official [generateContent REST API](https://ai.google.dev/api/generate-content)
with the existing HTTP client, so no extra SDK is required. Keep the key in the
server `.env` file, which is ignored by Git. Do not put it in frontend code or a
`VITE_` environment variable.

Start with `bash run-local.sh` after saving the configuration. The pipeline remains:
question → local Ollama `bge-m3` embedding → existing ChromaDB similarity search →
up to five retrieved transcript excerpts → selected LLM → answer and timestamped sources.
If the closest match exceeds `RAG_MAX_COSINE_DISTANCE` (default `0.35`), the API
returns the one-line “not covered” reply with no sources and skips generation.
Lower values make retrieval stricter; this cutoff may need tuning for your transcripts.
When the LLM itself reports that the topic is not covered, source cards are also hidden.
With Gemini selected, your question and retrieved excerpts are sent to Google.
Ollama is still required for embeddings, but its local answer model is not required.
No reindexing is necessary when switching only the answer provider. Set
`LLM_PROVIDER=ollama` and restart to return to local generation.

Connection settings distinguish local embedding availability from the answer
provider. “Key configured” does not validate a Gemini key or make a billable request.
Invalid credentials, provider quota limits, filtered responses, and timeouts are
reported when asking a question. Gemini account usage and pricing apply to live calls.

Validation:

```bash
npm run build --prefix frontend
.venv-web/bin/python -m unittest discover -s tests -v
```

No hosting is configured or published. When ready to deploy, `npm run build
--prefix frontend` produces a static bundle. Restart FastAPI after building, and
it serves the interface at `/` alongside `/api`. A future server needs persistent
ChromaDB storage and access to the configured Ollama instance; a static frontend
alone cannot run the Python retrieval pipeline. Use `APP_ACCESS_TOKEN` or an
appropriate authentication gateway before opening the inference API publicly.

## Setup

1. Clone the repo and install the dependencies:
   ```
   pip install -r requirements.txt
   ```
2. Install Ollama, then pull the two models:
   ```
   ollama pull bge-m3
   ollama pull llama3.2
   ```
3. (Optional) To use OpenAI instead of `llama3.2`, copy `config.example.py` to `config.py` and put your API key in it. `config.py` is in `.gitignore`, so it is never committed.

## Usage

Run the steps in order:

```
python vidToMp3.py          # videos  -> audio
python mp3toJson.py         # audio   -> transcript chunks (jsons/)
python preprocess_json.py   # chunks  -> embeddings -> ChromaDB (chroma_db/)
python process_incoming.py  # ask questions
```

Example:

```
Ask a Question: how do I make a table in HTML?
```

The assistant replies with the answer and the video number, title and timestamps where it is taught.

If the question isn't covered by the course (for example something unrelated), the prompt tells the model to say so instead of making up an answer.

## Notes

- The course videos, audio, transcripts and the generated `chroma_db/` folder are not included in this repo. Run the pipeline on your own course videos to build them.
- Retrieval started as a pandas + `cosine_similarity` search over a saved file, and was moved to ChromaDB so that search is done by a vector database instead of scanning every row in memory.

## Ideas for next steps

- Better chunking of transcripts
- A small set of test questions to measure retrieval quality
- Reranking the retrieved chunks
- An agent layer (LangGraph) that decides when to search

### Deployment branch: Gemini embeddings

The default remains Ollama, so existing local configuration continues to work.
To create the separate Gemini index, keep your key in `.env` and set:

```dotenv
EMBEDDING_PROVIDER=gemini
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_EMBEDDING_DIMENSIONS=768
LLM_PROVIDER=gemini
```

Then run:

```bash
.venv-web/bin/python -m pip install -r requirements-web.txt
.venv-web/bin/python index_gemini.py
bash run-local.sh
```

Indexing sends transcript text to Google and consumes embedding quota. It saves
progress after each batch and resumes on rerun. Requests are spaced 65 seconds apart
(configurable with `GEMINI_INDEX_INTERVAL_SECONDS`). Temporary limits and upstream
failures retry with backoff and Google’s retry delay, up to eight times per batch.
Explicit daily quota limits stop with progress saved. The API rejects incomplete indexes.
The `course_passages_gemini_45s`
collection groups adjacent snippets into passages up to 45 seconds, without crossing
lesson boundaries. For the current course this produces 362 passages from 7,252 snippets.
The collection is separate from both the original `course_chunks` BGE-M3 collection
and the earlier partial `course_chunks_gemini` index. Neither is deleted.
Preview counts without network calls or database writes using:

```bash
.venv-web/bin/python index_gemini.py --dry-run
```
Changing the Gemini model or dimensions requires a fresh index at a different
`CHROMA_PATH`; the API rejects mismatched indexes. Query and document task types
follow Google's embedding API retrieval conventions.

The existing relevance cutoff is provisional for Gemini: assess relevant and
unrelated questions before publishing and tune `RAG_MAX_COSINE_DISTANCE`.
Render configuration and packaging the index are still pending. No public
hosting is created by these commands.

### Render deployment (free demo)

The Render blueprint uses Docker to build the React UI and FastAPI API into one
service, then restores the completed `course_passages_gemini_45s` Chroma index
into temporary runtime storage. Free Render storage is ephemeral, so startup
restores the bundled index on each cold start. The archive is about 34 MB.

Before pushing the deployment branch, package the local completed index:

```bash
./deploy/package_index.sh
```

Commit `deploy/coursewise-index.tar.gz` with the deployment code, push the branch,
and create a Render Blueprint from `render.yaml`. Add `GEMINI_API_KEY` in Render's
service environment. Never commit `.env`. Render free services sleep when idle;
requests after sleep can take about a minute to wake. Gemini's free quota also
limits daily answers. This is a hobby/demo setup, not guaranteed always-on hosting.

The deployment config selects `gemini-3.1-flash-lite`; confirm this model is
available to your Google AI Studio project before deploying. The React app and API
share one origin, and no separate frontend URL or CORS configuration is needed.

The public `/api/ask` endpoint allows 8 questions per client per minute, 40 per
client per rolling day, and 200 total per rolling day. Excess requests return
HTTP 429 with a `Retry-After` header. These in-memory counters reset when the
service restarts; for stronger abuse protection, use an edge rate limiter or
enable `APP_ACCESS_TOKEN` for a private demo.
