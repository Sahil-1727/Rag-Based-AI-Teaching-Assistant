import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, AudioLines, BookOpen, Bookmark, Check, ChevronDown, ChevronRight, Clock3, Code2, Copy, ExternalLink, FileText, Layers3, LoaderCircle, Menu, MessageSquare, Plus, Play, Search, Settings2, ShieldCheck, Sparkles, Trash2, WifiOff, X } from 'lucide-react';

const ReactMarkdown = lazy(() => import('react-markdown'));

const QUESTIONS = [
  { icon: Code2, title: 'Start with the fundamentals', text: 'How is an HTML page structured?', tag: 'HTML BASICS' },
  { icon: Layers3, title: 'Make sense of styling', text: 'Explain the CSS box model simply.', tag: 'CSS CONCEPTS' },
  { icon: FileText, title: 'Build something practical', text: 'How do I create a form in HTML?', tag: 'LEARN BY DOING' },
  { icon: Search, title: 'Find that one explanation', text: 'Where are semantic HTML tags explained?', tag: 'FIND A LESSON' },
];
const stamp = (seconds) => {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};
const duration = (seconds) => `${Math.ceil(seconds / 60)} min`;
function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function useStored(key, fallback) {
  const [value, setValue] = useState(() => readStored(key, fallback));
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing or full storage. */ } }, [key, value]);
  return [value, setValue];
}
function Mark({ small = false }) { return <span className={`brand-mark ${small ? 'small' : ''}`} aria-hidden="true"><span /><span /><span /><span /></span>; }
function LessonArt({ number, youtubeId, large = false }) {
  const type = Number(number) >= 14 ? 'css' : 'html';
  return <div className={`lesson-art ${type} ${large ? 'large' : ''}`} aria-hidden="true"><span className="art-grid" />{youtubeId && <img className="video-thumbnail" src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} />}<Code2 /><span className="art-language">{type.toUpperCase()}</span><span className="art-number">{String(number).padStart(2, '0')}</span></div>;
}

function VideoPreview({ videoId, title, start = 0, autoPlay = false }) {
  const [playing, setPlaying] = useState(autoPlay);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const seconds = Math.max(0, Math.floor(start));
  if (!videoId) return <div className="video-unavailable"><BookOpen size={28} /><p>A video link hasn’t been added for this lesson yet.</p></div>;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`;
  return <div className="video-preview">
    <div className="video-player">
      {playing ? <iframe title={`${title} — original YouTube video`} src={`https://www.youtube-nocookie.com/embed/${videoId}?start=${seconds}&autoplay=1&rel=0`} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /> : <button className="video-poster" onClick={() => setPlaying(true)} aria-label={`Preview ${title}${seconds ? ` from ${stamp(seconds)}` : ''}`}>
        {!thumbnailFailed && <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt={`Thumbnail for ${title}`} onError={() => setThumbnailFailed(true)} />}
        <span className="poster-shade" /><span className="poster-label">ORIGINAL COURSE VIDEO</span><span className="video-play"><Play size={25} fill="currentColor" /></span><span className="poster-caption">{seconds ? `Play from ${stamp(seconds)}` : 'Preview this lesson'} <ArrowRight size={14} /></span>
      </button>}
    </div>
    <div className="video-watch-row"><span><span className="youtube-badge"><Play size={10} fill="currentColor" /></span> {seconds ? `Starts at ${stamp(seconds)}` : 'Watch the original lesson'}</span><a href={watchUrl} target="_blank" rel="noopener noreferrer">Watch on YouTube <ExternalLink size={13} /></a></div>
  </div>;
}

export default function App() {
  const [view, setView] = useState('ask');
  const [course, setCourse] = useState({ lessons: [], title: 'Sigma Web Development' });
  const [courseLoading, setCourseLoading] = useState(true);
  const [courseError, setCourseError] = useState('');
  const [health, setHealth] = useState(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sessions, setSessions] = useStored('coursewise.sessions.v1', []);
  const [saved, setSaved] = useStored('coursewise.saved.v1', []);
  const [activeId, setActiveId] = useState(null);
  const [scope, setScope] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [transcriptError, setTranscriptError] = useState('');
  const [transcriptLimit, setTranscriptLimit] = useState(80);
  const [mobileNav, setMobileNav] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [settings, setSettings] = useState(false);
  const [apiBase, setApiBase] = useStored('coursewise.apiBase.v1', '');
  const [baseDraft, setBaseDraft] = useState(apiBase);
  const [token, setToken] = useState(() => { try { return sessionStorage.getItem('coursewise.token') || ''; } catch { return ''; } });
  const [tokenDraft, setTokenDraft] = useState(token);
  const [reloadKey, setReloadKey] = useState(0);
  const [copied, setCopied] = useState(null);
  const textarea = useRef(null);
  const bottom = useRef(null);
  const modalClose = useRef(null);
  const active = sessions.find(s => s.id === activeId);
  const messages = active?.messages || [];
  const latestSources = [...messages].reverse().find(m => m.role === 'assistant')?.sources || [];
  const currentScope = course.lessons.find(l => l.number === scope);
  const lessonList = course.lessons.filter(l => (view !== 'saved' || saved.includes(l.number)) && (filter === 'all' || (filter === 'css' ? /\bcss\b/i.test(l.title) : !/\bcss\b/i.test(l.title))) && `${l.title} ${l.number}`.toLowerCase().includes(search.toLowerCase()));
  const totalMinutes = Math.round(course.lessons.reduce((n, l) => n + l.duration, 0) / 60);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    function resize() { setCompact(media.matches); if (!media.matches) setMobileNav(false); }
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  async function api(path, options = {}) {
    const response = await fetch(`${apiBase}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
    let data;
    try { data = await response.json(); } catch { throw new Error('The API returned an unexpected response. Check your connection settings.'); }
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Something went wrong. Please try again.');
    return data;
  }

  useEffect(() => {
    let cancelled = false;
    setCourseLoading(true); setCourseError('');
    api('/api/course').then(data => { if (!cancelled) setCourse(data); }).catch(e => { if (!cancelled) setCourseError(e.message === 'Failed to fetch' ? 'The course API is offline. Start the Python server, then reconnect.' : e.message); }).finally(() => { if (!cancelled) setCourseLoading(false); });
    function check() { api('/api/health').then(data => { if (!cancelled) setHealth(data); }).catch(() => { if (!cancelled) setHealth({ status: 'offline', ready: false }); }); }
    check(); const interval = setInterval(check, 30000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [apiBase, token, reloadKey]);

  useEffect(() => {
    if (!drawer) return;
    let cancelled = false;
    setTranscript(null); setTranscriptError(''); setTranscriptLimit(80);
    api(`/api/lessons/${encodeURIComponent(drawer.number)}`).then(data => { if (!cancelled) setTranscript(data); }).catch(e => { if (!cancelled) setTranscriptError(e.message); });
    return () => { cancelled = true; };
  }, [drawer?.number, apiBase, token]);

  useEffect(() => { if (messages.length || busy) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length, busy]);
  useEffect(() => {
    if (!drawer && !settings && !mobileNav) return;
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => modalClose.current?.focus());
    function keydown(e) {
      if (e.key === 'Escape') { setDrawer(null); setSettings(false); setMobileNav(false); }
      if (e.key !== 'Tab') return;
      const dialog = document.querySelector('[aria-modal="true"]');
      const focusable = dialog?.querySelectorAll('button:not([disabled]), input, textarea, select, a[href]');
      if (!focusable?.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', keydown);
    return () => { cancelAnimationFrame(frame); document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, [!!drawer, settings, mobileNav]);
  useEffect(() => {
    if (!transcript || drawer?.start === undefined) return;
    const selected = transcript.chunks.findIndex(c => c.start === drawer.start);
    setTranscriptLimit(old => Math.max(old, selected + 30));
  }, [transcript, drawer?.start]);
  useEffect(() => {
    if (drawer?.start === undefined || !transcript) return;
    document.getElementById(`chunk-${drawer.start}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [transcript, drawer?.start, transcriptLimit]);

  function navigate(next) { setView(next); setMobileNav(false); setSearch(''); setFilter('all'); }
  function newChat() { if (busy) return; setActiveId(null); setQuery(''); setError(''); setScope(null); navigate('ask'); textarea.current?.focus(); }
  function toggleSaved(number) { setSaved(old => old.includes(number) ? old.filter(n => n !== number) : [...old, number]); }
  function updateSession(id, message, title) {
    setSessions(old => {
      const existing = old.find(s => s.id === id);
      return [{ id, title: existing?.title || title, messages: [...(existing?.messages || []), message], updated: Date.now() }, ...old.filter(s => s.id !== id)].slice(0, 15);
    });
  }
  async function submit(event, suggestion) {
    event?.preventDefault();
    const question = (suggestion || query).trim();
    if (!question || busy) return;
    const id = activeId || crypto.randomUUID();
    setView('ask'); setActiveId(id); setBusy(true); setError(''); setQuery('');
    updateSession(id, { role: 'user', text: question, lesson: scope }, question);
    try {
      const result = await api('/api/ask', { method: 'POST', body: JSON.stringify({ question, lesson: scope }) });
      updateSession(id, { role: 'assistant', text: result.answer, sources: result.sources }, question);
    } catch (e) { setError(e.message === 'Failed to fetch' ? 'The assistant is offline. Check the Python API and try again.' : e.message); }
    finally { setBusy(false); textarea.current?.focus(); }
  }
  async function copyAnswer(text, index) {
    try { await navigator.clipboard.writeText(text); setCopied(index); setTimeout(() => setCopied(null), 2000); } catch { setError('Your browser could not copy this answer. Select the text to copy it manually.'); }
  }
  function connect(event) {
    event.preventDefault();
    const base = baseDraft.trim().replace(/\/+$/, '');
    if (base && !/^https?:\/\//.test(base)) { event.target.elements.base.setCustomValidity('Use an http:// or https:// URL.'); event.target.elements.base.reportValidity(); return; }
    setApiBase(base); setToken(tokenDraft.trim());
    try { sessionStorage.setItem('coursewise.token', tokenDraft.trim()); } catch { /* Token remains in memory. */ }
    setReloadKey(n => n + 1); setSettings(false);
  }
  const closeButton = (fn) => <button ref={modalClose} className="icon-button" onClick={fn} aria-label="Close"><X size={20} /></button>;

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    {mobileNav && <div className="nav-scrim" onClick={() => setMobileNav(false)} />}
    <aside inert={compact && !mobileNav ? true : undefined} className={`sidebar ${mobileNav ? 'mobile-open' : ''}`} role={mobileNav ? 'dialog' : undefined} aria-modal={mobileNav ? 'true' : undefined} aria-label="Workspace navigation">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); newChat(); }}><Mark /><span>coursewise<span className="brand-dot">.</span></span></a>
      {mobileNav && <div className="mobile-close">{closeButton(() => setMobileNav(false))}</div>}
      <div className="workspace-switch"><span className="workspace-icon"><Code2 size={19} /></span><div><strong>My learning space</strong><span>Personal workspace</span></div><ShieldCheck size={15} /></div>
      <button className="new-chat" disabled={busy} onClick={newChat}><Plus size={17} /> New conversation <span>↗</span></button>
      <span className="nav-label">WORKSPACE</span>
      <nav className="main-nav" aria-label="Main navigation">
        <button aria-pressed={view === 'ask'} className={view === 'ask' ? 'active' : ''} onClick={() => navigate('ask')}><MessageSquare size={18} /> Ask assistant <span className="tiny-spark"><Sparkles size={13} /></span></button>
        <button aria-pressed={view === 'library'} className={view === 'library' ? 'active' : ''} onClick={() => navigate('library')}><BookOpen size={18} /> Course library <span className="nav-count">{course.lessons.length || '—'}</span></button>
        <button aria-pressed={view === 'saved'} className={view === 'saved' ? 'active' : ''} onClick={() => navigate('saved')}><Bookmark size={18} /> Saved lessons {saved.length > 0 && <span className="nav-count">{saved.length}</span>}</button>
      </nav>
      <div className="history-heading"><span className="nav-label">RECENT CONVERSATIONS</span>{sessions.length > 0 && <button className="icon-button" disabled={busy} aria-label="Clear conversation history" title="Clear conversation history" onClick={() => { if (window.confirm('Delete your conversation history from this browser?')) { setSessions([]); setActiveId(null); setError(''); } }}><Trash2 size={13} /></button>}</div>
      <div className="history-list">{sessions.length ? sessions.map(s => <button key={s.id} disabled={busy} className={activeId === s.id ? 'selected' : ''} onClick={() => { setActiveId(s.id); navigate('ask'); setError(''); }}><MessageSquare size={14} /><span>{s.title}</span></button>) : <p className="history-empty">Your next great question<br />starts a conversation.</p>}</div>
      <div className="sidebar-bottom"><div className="learning-note"><span className="note-orbit">✳</span><strong>Curiosity looks good on you.</strong><p>One question closer to<br />your next “aha” moment.</p></div><button className="profile-row" onClick={() => { setBaseDraft(apiBase); setTokenDraft(token); setMobileNav(false); setSettings(true); }}><span className="avatar">Y</span><span><strong>Your workspace</strong><small>Learning, at your pace</small></span><Settings2 size={17} /></button></div>
    </aside>

    <div className="main-shell">
      <header className="topbar"><div className="breadcrumbs"><button className="icon-button menu-button" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={21} /></button><span>Workspace</span><ChevronRight size={14} /><strong>Sigma Web Development</strong><span className="course-pill">COURSE</span></div><button className={`connection-status ${health?.ready ? 'online' : ''}`} onClick={() => { setBaseDraft(apiBase); setTokenDraft(token); setMobileNav(false); setSettings(true); }}><span className="status-dot" />{!health ? 'Connecting' : health.ready ? 'Assistant ready' : 'Connection setup'}<ChevronDown size={12} /></button></header>
      <div className={`workspace-content ${view !== 'ask' ? 'full-width' : ''}`}>
        <main id="main-content" tabIndex={-1} className={`main-content ${messages.length ? 'has-conversation' : ''}`}>
          {view === 'ask' ? <>
            <div className="section-top"><span><span className="section-dot" /> YOUR LEARNING COMPANION</span><span className="quiet-label"><ShieldCheck size={13} /> Grounded in your course</span></div>
            {messages.length === 0 ? <div className="welcome">
              <div className="welcome-symbol"><Mark /><span className="orbit-dot" /><span className="orbit-line" /></div>
              <div className="eyebrow">LESS SEARCHING. MORE UNDERSTANDING.</div>
              <h1>A little clarity.<br />A lot of <em>possibility.</em></h1>
              <p>Your course has the answers. Let’s find them together.<br className="desktop-break" /> Ask anything, untangle a concept, or pick up where you left off.</p>
              <div className="welcome-chips"><span><BookOpen size={13} /> Your lessons</span><span className="chip-plus">+</span><span><Sparkles size={13} /> A little AI</span><span className="chip-equals">=</span><span className="chip-result">Your next breakthrough <ArrowUp size={12} /></span></div>
              <div className="suggestions-heading"><span>A FEW PLACES TO START</span><span>Follow your curiosity <ArrowDown size={12} /></span></div>
              <div className="suggestions">{QUESTIONS.map(q => <button key={q.title} className="suggestion" disabled={busy} onClick={e => submit(e, q.text)}><div className="suggestion-top"><span className="suggestion-icon"><q.icon size={17} /></span><span>{q.tag}</span><ArrowUp className="suggestion-arrow" size={15} /></div><strong>{q.title}</strong><p>{q.text}</p></button>)}</div>
            </div> : <div className="conversation" aria-live="polite" aria-busy={busy}>
              {messages.map((m, i) => m.role === 'user' ? <div className="user-message" key={i}><span className="message-avatar">Y</span><div><span className="message-author">You {m.lesson && <small>· Lesson {m.lesson}</small>}</span><p>{m.text}</p></div></div> : <article className="assistant-message" key={i}><Mark small /><div className="answer-content"><span className="message-author">Coursewise <span className="ai-badge">ASSISTANT</span></span><div className="markdown"><Suspense fallback={<p>{m.text}</p>}><ReactMarkdown>{m.text}</ReactMarkdown></Suspense></div><div className="answer-sources">{m.sources?.map((s, n) => <button key={n} onClick={() => setDrawer(s)}><span>{n + 1}</span> Lesson {s.number} <span className="source-time">{stamp(s.start)}</span><ArrowUp size={12} /></button>)}</div><button className="copy-answer" onClick={() => copyAnswer(m.text, i)}>{copied === i ? <Check size={13} /> : <Copy size={13} />}{copied === i ? 'Copied' : 'Copy answer'}</button></div></article>)}
              {busy && <div className="thinking"><Mark small /><div><strong>Connecting the dots<span className="loading-dots">...</span></strong><p>Finding relevant excerpts and preparing your answer.</p></div></div>}
              <div ref={bottom} />
            </div>}
            <div className="composer-wrap">
              {error && <div className="error-message" role="alert"><WifiOff size={17} /><div>{error}<button onClick={() => { const lastQuestion = [...messages].reverse().find(m => m.role === 'user'); if (lastQuestion) { setQuery(lastQuestion.text); setError(''); textarea.current?.focus(); } }}>Edit question and retry <ArrowRight size={13} /></button></div><button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}
              <form className={`composer ${busy ? 'is-busy' : ''}`} onSubmit={submit}>
                {currentScope && <div className="scope-chip"><BookOpen size={12} /> Lesson {scope}: {currentScope.title}<button type="button" onClick={() => setScope(null)} aria-label="Remove lesson filter"><X size={12} /></button></div>}
                <label className="sr-only" htmlFor="question">Ask a question about your course</label>
                <textarea id="question" ref={textarea} value={query} onChange={e => setQuery(e.target.value)} maxLength={2000} disabled={busy} rows={2} placeholder={currentScope ? `What would you like to know about lesson ${scope}?` : 'What would you like to understand today?'} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(e); } }} />
                <div className="composer-footer"><span><span className="course-context"><BookOpen size={14} /><span>{scope ? 'Selected lesson' : 'Sigma Web Development'}</span></span><span className="context-badge">{scope ? '1 lesson' : 'Course context'}</span></span><div><span className="keyboard-hint">↵ to ask</span><button type="submit" className="send-button" disabled={!query.trim() || busy} aria-label="Send question">{busy ? <LoaderCircle size={18} className="spin" /> : <ArrowUp size={19} />}</button></div></div>
              </form>
              <p className="composer-disclaimer"><ShieldCheck size={12} /> Answers from your course, with sources to explore. <span>AI can make mistakes.</span></p>
            </div>
          </> : <div className="library-view"><div className="section-top"><span><span className="section-dot" /> YOUR KNOWLEDGE, ORGANIZED</span></div><div className="library-header"><div className="eyebrow">{view === 'saved' ? 'KEEP THE GOOD STUFF CLOSE' : 'A HOME FOR EVERY “AHA”'}</div><h1>{view === 'saved' ? 'Your saved lessons.' : 'Meet your course.'}</h1><p>{view === 'saved' ? 'The explanations you want to come back to. Saved on this browser.' : 'Explore the lessons. Find a concept. Make it click.'}</p></div><div className="library-toolbar"><div className="filter-tabs" role="group" aria-label="Filter lessons">{['all', 'html', 'css'].map(f => <button key={f} aria-pressed={filter === f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>{f === 'all' ? 'All lessons' : f.toUpperCase()}</button>)}</div><label className="search-input"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search lessons..." aria-label="Search lessons" />{search && <button onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}</label></div><p className="results-count">{lessonList.length} {lessonList.length === 1 ? 'lesson' : 'lessons'} {view === 'saved' ? 'saved' : 'to explore'}</p>{renderCourseState()}<div className="lesson-grid">{lessonList.map(l => <article className="lesson-card" key={l.number}><button className="lesson-art-button" aria-label={`Open lesson ${l.number}: ${l.title}`} onClick={() => setDrawer(l)}><LessonArt number={l.number} youtubeId={l.youtube_id} large /><span className="art-open"><Play size={18} fill="currentColor" /></span></button><div className="lesson-card-body"><div className="lesson-meta"><span>LESSON {String(l.number).padStart(2, '0')}</span><span><Clock3 size={12} /> {duration(l.duration)}</span></div><button className="lesson-title" onClick={() => setDrawer(l)}>{l.title}</button><div className="lesson-card-footer"><button onClick={() => { setScope(l.number); setActiveId(null); setError(''); navigate('ask'); textarea.current?.focus(); }}>Ask about this lesson <ArrowRight size={14} /></button><button className={`icon-button ${saved.includes(l.number) ? 'is-saved' : ''}`} aria-label={`${saved.includes(l.number) ? 'Unsave' : 'Save'} lesson ${l.number}`} aria-pressed={saved.includes(l.number)} onClick={() => toggleSaved(l.number)}><Bookmark size={17} /></button></div></div></article>)}</div>{!courseLoading && !courseError && lessonList.length === 0 && <div className="empty-state"><Bookmark size={30} /><h3>{view === 'saved' && !saved.length ? 'Make room for your favorites.' : 'No lessons found.'}</h3><p>{view === 'saved' && !saved.length ? 'Use the bookmark on any lesson to save it here.' : 'Try another search or explore all course lessons.'}</p><button className="text-link" onClick={() => { navigate('library'); setSearch(''); }}>Explore the course <ArrowRight size={15} /></button></div>}</div>}
        </main>

        {view === 'ask' && <aside className="context-panel" aria-label="Course context"><div className="context-heading"><span>THE KNOWLEDGE BEHIND THE ANSWER</span><Layers3 size={15} /></div><div className="course-cover"><div className="cover-top"><span>YOUR COURSE COLLECTION</span><span>01 / 01</span></div><div className="cover-graphic"><div className="code-window"><div><i /><i /><i /></div><span>&lt;<b>your future</b>&gt;</span><span className="code-indent">starts here<span className="cursor">_</span></span><span>&lt;/<b>your future</b>&gt;</span></div><div className="cover-spark">✳</div></div><div className="cover-bottom"><span>WEB<br />DEVELOPMENT</span><span className="cover-arrow">↗</span></div></div><div className="course-summary"><div className="eyebrow">FROM FIRST TAG TO FIRST WEBSITE</div><h2>Sigma Web Development</h2><p>Your foundation for building things<br />on the web. One concept at a time.</p><div className="course-stats"><span><BookOpen size={13} /> {course.lessons.length || '—'} lessons</span><span><Clock3 size={13} /> {totalMinutes ? `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m` : '—'}</span></div><button className="browse-course" onClick={() => navigate('library')}>Explore course library <ArrowRight size={15} /></button></div><div className="panel-divider" />{latestSources.length ? <><div className="panel-section-label"><span>SOURCES FOR YOUR ANSWER</span><span>{latestSources.length}</span></div><div className="source-list">{latestSources.map((s, i) => <button key={i} onClick={() => setDrawer(s)}><span className="citation-number">{i + 1}</span><div><strong>{s.title}</strong><span>Lesson {s.number} · {stamp(s.start)}–{stamp(s.end)}</span></div><ArrowUp size={14} /></button>)}</div></> : <><div className="panel-section-label"><span>A GLIMPSE INSIDE</span><button onClick={() => navigate('library')}>View all <ArrowRight size={12} /></button></div>{renderCourseState()}<div className="preview-lessons">{course.lessons.slice(0, 3).map(l => <button key={l.number} onClick={() => setDrawer(l)}><LessonArt number={l.number} youtubeId={l.youtube_id} /><div><span>LESSON {String(l.number).padStart(2, '0')}</span><strong>{l.title}</strong><small>{duration(l.duration)} <span>·</span> {l.youtube_id ? 'YouTube video' : 'Transcript available'}</small></div><ChevronRight size={14} /></button>)}</div></>}<div className="grounding-note"><span><ShieldCheck size={18} /></span><div><strong>A little more confidence.</strong><p>Every answer comes with the lesson excerpts it’s based on. Go straight to the source.</p></div></div><div className="panel-footer"><span className="status-dot" /> Built around your course. And your curiosity.</div></aside>}
      </div>
    </div>

    {drawer && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDrawer(null); }}><section className="lesson-drawer" role="dialog" aria-modal="true" aria-labelledby="lesson-dialog-title"><div className="drawer-top"><span><BookOpen size={15} /> LESSON {String(drawer.number).padStart(2, '0')}</span>{closeButton(() => setDrawer(null))}</div><VideoPreview key={`${drawer.number}:${drawer.start || 0}`} videoId={drawer.youtube_id || course.lessons.find(l => l.number === drawer.number)?.youtube_id} title={drawer.title} start={drawer.start || 0} autoPlay={drawer.play} /><div className="drawer-heading"><div className="eyebrow">YOUR COURSE, IN FOCUS</div><h2 id="lesson-dialog-title">{drawer.title}</h2><div className="video-attribution"><span className="creator-avatar">C</span><span><strong>CodeWithHarry</strong><small>Original course on YouTube</small></span><a href={course.playlist_url || 'https://www.youtube.com/playlist?list=PLu0W_9lII9agq5TrH9XLIKQvv0iaF2X3w'} target="_blank" rel="noopener noreferrer">Full playlist <ExternalLink size={12} /></a></div><div className="drawer-actions"><button className="primary-button" onClick={() => { setScope(drawer.number); setActiveId(null); setError(''); setDrawer(null); navigate('ask'); setQuery(''); }}>Ask about this lesson <Sparkles size={15} /></button><button className={`secondary-button ${saved.includes(drawer.number) ? 'is-saved' : ''}`} aria-pressed={saved.includes(drawer.number)} onClick={() => toggleSaved(drawer.number)}><Bookmark size={16} />{saved.includes(drawer.number) ? 'Saved' : 'Save'}</button></div></div><div className="transcript-heading"><span><AudioLines size={16} /> Lesson transcript</span><small>Timestamped excerpts</small></div><div className="transcript-body">{transcriptError ? <div className="error-message" role="alert">{transcriptError}</div> : !transcript ? <div className="loading-state"><LoaderCircle size={20} className="spin" /> Loading transcript…</div> : transcript.chunks.slice(0, transcriptLimit).map((c, i) => <div id={`chunk-${c.start}`} key={i} className={`transcript-chunk ${drawer.start === c.start ? 'highlighted' : ''}`}><button className="transcript-time" aria-label={`Play video at ${stamp(c.start)}`} onClick={() => setDrawer({ ...drawer, start: c.start, play: true })}><Play size={9} />{stamp(c.start)}</button><p>{c.text}</p></div>)}{transcript && transcript.chunks.length > transcriptLimit && <button className="load-transcript" onClick={() => setTranscriptLimit(n => n + 80)}>Show more transcript <ChevronDown size={15} /><span>{Math.min(transcriptLimit, transcript.chunks.length)} of {transcript.chunks.length} excerpts</span></button>}</div><div className="drawer-foot"><FileText size={13} /> Click a timestamp to play the original video at that moment</div></section></div>}

    {settings && <div className="modal-backdrop settings-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setSettings(false); }}><section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="drawer-top"><span><Settings2 size={16} /> WORKSPACE SETTINGS</span>{closeButton(() => setSettings(false))}</div><h2 id="settings-title">Let’s get connected.</h2><p>The course library works independently. Answers use course search and your selected answer provider.</p><div className="connection-checks">{[['Python API', health?.status === 'ok'], ['Course search index', health?.index_ready], [health?.embedding_provider === 'gemini' ? 'Gemini embeddings' : 'Local embeddings', health?.embedding_ready, health?.embedding_provider === 'gemini'], [health?.llm_provider === 'gemini' ? 'Gemini API' : 'Local answer model', health?.generation_ready, health?.llm_provider === 'gemini']].map(([label, ok, configured]) => <div key={label}><span>{label}</span><span className={ok ? 'check-ok' : 'check-pending'}>{ok ? <Check size={14} /> : <span className="status-dot" />}{ok ? (configured ? 'Key configured' : 'Connected') : 'Not connected'}</span></div>)}</div>{(health?.llm_provider === 'gemini' || health?.embedding_provider === 'gemini') && <p>Gemini handles {health?.embedding_provider === 'gemini' ? 'question embeddings' : ''}{health?.embedding_provider === 'gemini' && health?.llm_provider === 'gemini' ? ' and ' : ''}{health?.llm_provider === 'gemini' ? 'answer generation' : ''}. The server key is configured; this status check does not validate it.</p>}<form onSubmit={connect}><label htmlFor="api-base">API address <span>Optional for local development</span></label><input id="api-base" name="base" type="url" value={baseDraft} onChange={e => { setBaseDraft(e.target.value); e.target.setCustomValidity(''); }} placeholder="Same origin (default)" /><label htmlFor="access-token">Workspace access token <span>If configured on your server</span></label><input id="access-token" type="password" value={tokenDraft} onChange={e => setTokenDraft(e.target.value)} autoComplete="off" placeholder="Not required by default" /><p className="settings-hint">The token stays in this browser tab. Model credentials belong on your Python server.</p><button className="primary-button" type="submit">Save & reconnect <ArrowRight size={15} /></button></form></section></div>}
  </div>;

  function renderCourseState() {
    if (courseLoading) return <div className="loading-state" role="status"><LoaderCircle size={18} className="spin" /> Opening your course…</div>;
    if (courseError) return <div className="course-error" role="alert"><WifiOff size={18} /><p>{courseError}</p><button onClick={() => setReloadKey(n => n + 1)}>Reconnect <ArrowRight size={13} /></button></div>;
    if (!course.lessons.length) return <div className="course-error"><BookOpen size={20} /><p>Your course library is empty. Add transcripts to jsons/ or build the ChromaDB course index.</p><button onClick={() => setReloadKey(n => n + 1)}>Refresh library <ArrowRight size={13} /></button></div>;
    return null;
  }
}
