import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ExternalLink,
  EyeOff,
  Globe,
  History,
  Lock,
  MoreVertical,
  Plus,
  RotateCw,
  Search,
  Star,
  WifiOff,
  X,
} from 'lucide-react';
import { HardwareState } from '../../../types/android';

interface ChromeAppProps {
  hardware: HardwareState;
  onLog: (level: 'V' | 'D' | 'I' | 'W' | 'E', tag: string, msg: string) => void;
}

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

interface LoadedPage {
  url: string;
  status: number;
  title: string;
  description: string;
  headings: string[];
  paragraphs: string[];
  links: { text: string; url: string }[];
}

interface ChromeTab {
  id: string;
  incognito: boolean;
  mode: 'newtab' | 'search' | 'page' | 'iframe';
  url: string;
  title: string;
  query: string;
  searchResults: SearchResult[];
  pageData: LoadedPage | null;
  loading: boolean;
  error: string | null;
  historyStack: string[];
  historyIndex: number;
}

const SHORTCUTS = [
  { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Android_(operating_system)', color: 'bg-slate-700' },
  { name: 'GitHub', url: 'https://github.com/android', color: 'bg-zinc-900' },
  { name: 'Android Dev', url: 'https://developer.android.com/compose', color: 'bg-emerald-600' },
  { name: 'Example', url: 'https://example.com', color: 'bg-sky-600' },
];

function createNewTab(incognito = false): ChromeTab {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    incognito,
    mode: 'newtab',
    url: '',
    title: incognito ? 'New Incognito tab' : 'New tab',
    query: '',
    searchResults: [],
    pageData: null,
    loading: false,
    error: null,
    historyStack: [],
    historyIndex: -1,
  };
}

export const ChromeApp: React.FC<ChromeAppProps> = ({ hardware, onLog }) => {
  const [tabs, setTabs] = useState<ChromeTab[]>(() => [createNewTab(false)]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [omnibox, setOmnibox] = useState('');
  const [showTabSwitcher, setShowTabSwitcher] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showBookmarksView, setShowBookmarksView] = useState<'none' | 'bookmarks' | 'history'>('none');

  const [bookmarks, setBookmarks] = useState<{ title: string; url: string }[]>([
    { title: 'Android Developers', url: 'https://developer.android.com/compose' },
    { title: 'Wikipedia — Android OS', url: 'https://en.wikipedia.org/wiki/Android_(operating_system)' },
  ]);
  const [browsingHistory, setBrowsingHistory] = useState<{ title: string; url: string; time: string }[]>([]);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const isOffline =
    hardware.airplaneMode || (!hardware.wifiEnabled && hardware.cellularType === 'Offline');
  const isDark = hardware.darkMode || activeTab.incognito;

  const updateTab = (tabId: string, updater: (prev: ChromeTab) => ChromeTab) => {
    setTabs((list) => list.map((tab) => (tab.id === tabId ? updater(tab) : tab)));
  };

  const runSearch = async (query: string, tabId = activeTab.id) => {
    const clean = query.trim();
    if (!clean) return;
    setShowBookmarksView('none');
    setOmnibox(clean);

    if (isOffline) {
      updateTab(tabId, (t) => ({
        ...t,
        mode: 'search',
        query: clean,
        url: `https://www.google.com/search?q=${encodeURIComponent(clean)}`,
        title: `${clean} - Google Search`,
        loading: false,
        error: 'ERR_INTERNET_DISCONNECTED',
      }));
      return;
    }

    updateTab(tabId, (t) => ({
      ...t,
      mode: 'search',
      query: clean,
      url: `https://www.google.com/search?q=${encodeURIComponent(clean)}`,
      title: `${clean} - Search`,
      loading: true,
      error: null,
    }));
    onLog('I', 'ChromeNetwork', `Search query="${clean}"`);

    try {
      const resp = await fetch(`/api/chrome/search?q=${encodeURIComponent(clean)}`);
      const data = await resp.json();
      updateTab(tabId, (t) => ({
        ...t,
        loading: false,
        searchResults: Array.isArray(data.results) ? data.results : [],
        error: data.results?.length ? null : 'No live results returned.',
      }));
    } catch {
      updateTab(tabId, (t) => ({
        ...t,
        loading: false,
        error: 'Network timeout while contacting search gateway.',
      }));
    }
  };

  const openUrl = async (rawUrl: string, tabId = activeTab.id, useReader = false) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setShowBookmarksView('none');

    const normalized =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;

    setOmnibox(normalized);

    if (isOffline) {
      updateTab(tabId, (t) => ({
        ...t,
        mode: 'page',
        url: normalized,
        title: normalized,
        loading: false,
        error: 'ERR_INTERNET_DISCONNECTED',
      }));
      return;
    }

    if (!useReader) {
      updateTab(tabId, (t) => {
        const nextStack = [...t.historyStack.slice(0, t.historyIndex + 1), normalized];
        return {
          ...t,
          mode: 'iframe',
          url: normalized,
          title: normalized,
          loading: false,
          error: null,
          historyStack: nextStack,
          historyIndex: nextStack.length - 1,
        };
      });
      if (!activeTab.incognito) {
        setBrowsingHistory((h) => [
          {
            title: normalized,
            url: normalized,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...h.slice(0, 29),
        ]);
      }
      onLog('I', 'ChromeBlink', `Rendered live webpage: ${normalized}`);
      return;
    }

    updateTab(tabId, (t) => {
      const nextStack = [...t.historyStack.slice(0, t.historyIndex + 1), normalized];
      return {
        ...t,
        mode: 'page',
        url: normalized,
        title: normalized,
        loading: true,
        error: null,
        historyStack: nextStack,
        historyIndex: nextStack.length - 1,
      };
    });
    onLog('I', 'ChromeBlink', `GET (Reader) ${normalized}`);

    try {
      const resp = await fetch(`/api/chrome/page?url=${encodeURIComponent(normalized)}`);
      const data = await resp.json();
      if (!resp.ok || data.error) {
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          error: data.error || `HTTP ${resp.status}`,
        }));
        return;
      }
      updateTab(tabId, (t) => ({
        ...t,
        loading: false,
        url: data.url || normalized,
        title: data.title || normalized,
        pageData: data,
      }));
    } catch {
      updateTab(tabId, (t) => ({
        ...t,
        loading: false,
        error: 'Failed to load remote webpage.',
      }));
    }
  };

  const handleOmniboxSubmit = (input: string) => {
    const val = input.trim();
    if (!val) return;
    const looksLikeUrl =
      val.startsWith('http://') ||
      val.startsWith('https://') ||
      (!val.includes(' ') && val.includes('.'));
    if (looksLikeUrl) {
      openUrl(val);
    } else {
      runSearch(val);
    }
  };

  const isBookmarked = bookmarks.some((b) => b.url === activeTab.url);

  const toggleBookmark = () => {
    if (!activeTab.url) return;
    if (isBookmarked) {
      setBookmarks((b) => b.filter((x) => x.url !== activeTab.url));
    } else {
      setBookmarks((b) => [{ title: activeTab.title || activeTab.url, url: activeTab.url }, ...b]);
    }
  };

  const addTab = (incognito = false) => {
    const tab = createNewTab(incognito);
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    setOmnibox('');
    setShowTabSwitcher(false);
    setShowMenu(false);
  };

  const closeTab = (id: string) => {
    if (tabs.length === 1) {
      const fresh = createNewTab(false);
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      setOmnibox('');
      return;
    }
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (activeTabId === id) {
      setActiveTabId(next[next.length - 1].id);
      setOmnibox(next[next.length - 1].url);
    }
  };

  const bgClass = activeTab.incognito
    ? 'bg-zinc-950 text-zinc-100'
    : isDark
    ? 'bg-slate-950 text-slate-100'
    : 'bg-white text-slate-900';

  const barBg = activeTab.incognito
    ? 'bg-zinc-900 border-zinc-800'
    : isDark
    ? 'bg-slate-900 border-slate-800'
    : 'bg-slate-100 border-slate-200';

  return (
    <div dir="ltr" className={`relative flex-1 flex flex-col overflow-hidden ${bgClass}`}>
      {/* Chrome Top Toolbar */}
      <div className={`px-2.5 py-2 border-b flex items-center gap-1.5 shrink-0 ${barBg}`}>
        <button
          type="button"
          onClick={() => {
            updateTab(activeTab.id, (t) => ({
              ...t,
              mode: 'newtab',
              url: '',
              title: t.incognito ? 'New Incognito tab' : 'New tab',
              error: null,
            }));
            setOmnibox('');
            setShowBookmarksView('none');
          }}
          className="p-1.5 rounded-full hover:bg-slate-500/15 cursor-pointer shrink-0"
          title="Chrome Home"
        >
          <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-blue-500 via-emerald-400 to-amber-400 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-white ring-1 ring-blue-500" />
          </div>
        </button>

        {/* Omnibox */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleOmniboxSubmit(omnibox);
          }}
          className={`flex-1 flex items-center gap-1.5 px-3 py-1.5 rounded-full border min-w-0 ${
            isDark
              ? 'bg-slate-950/80 border-slate-700 text-white'
              : 'bg-white border-slate-300 text-slate-900'
          }`}
        >
          {activeTab.incognito ? (
            <EyeOff className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          ) : activeTab.url.startsWith('https://') ? (
            <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
          ) : (
            <Search className="w-3.5 h-3.5 opacity-50 shrink-0" />
          )}
          <input
            type="text"
            value={omnibox}
            onChange={(e) => setOmnibox(e.target.value)}
            placeholder="Search Google or type URL"
            className="w-full bg-transparent text-xs focus:outline-none min-w-0"
          />
          {omnibox && (
            <button
              type="button"
              onClick={() => setOmnibox('')}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </form>

        {/* Tab Count Button */}
        <button
          type="button"
          onClick={() => {
            setShowTabSwitcher((s) => !s);
            setShowMenu(false);
          }}
          className="w-6 h-6 rounded-md border-2 border-current text-[10px] font-bold flex items-center justify-center tabular-nums cursor-pointer shrink-0"
          title="Switch tabs"
        >
          {tabs.length}
        </button>

        {/* Overflow Menu */}
        <button
          type="button"
          onClick={() => setShowMenu((m) => !m)}
          className="p-1.5 rounded-full hover:bg-slate-500/15 cursor-pointer shrink-0"
          title="More options"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {/* Overflow Menu Dropdown */}
      {showMenu && (
        <div
          className={`absolute top-12 right-2 z-40 w-48 rounded-2xl border shadow-xl p-1.5 text-xs space-y-0.5 ${
            isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <button
            type="button"
            onClick={() => addTab(false)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-500/15 cursor-pointer text-left"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New tab</span>
          </button>
          <button
            type="button"
            onClick={() => addTab(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-500/15 cursor-pointer text-left"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>New Incognito tab</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowMenu(false);
              setShowBookmarksView('bookmarks');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-500/15 cursor-pointer text-left"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Bookmarks ({bookmarks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowMenu(false);
              setShowBookmarksView('history');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-500/15 cursor-pointer text-left"
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({browsingHistory.length})</span>
          </button>
          {activeTab.url && (
            <>
              <button
                type="button"
                onClick={() => {
                  toggleBookmark();
                  setShowMenu(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-500/15 cursor-pointer text-left"
              >
                <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'text-amber-400 fill-amber-400' : ''}`} />
                <span>{isBookmarked ? 'Remove bookmark' : 'Bookmark page'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  openUrl(
                    activeTab.url,
                    activeTab.id,
                    activeTab.mode === 'iframe'
                  );
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-500/15 cursor-pointer text-left"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{activeTab.mode === 'iframe' ? 'Reader mode' : 'Full Web View'}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Tab Switcher View */}
      {showTabSwitcher ? (
        <div className="flex-1 overflow-y-auto emulator-scroll p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Open Tabs ({tabs.length})</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => addTab(true)}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 text-white text-[11px] cursor-pointer"
              >
                + Incognito
              </button>
              <button
                type="button"
                onClick={() => addTab(false)}
                className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold cursor-pointer"
              >
                + New tab
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {tabs.map((tab) => (
              <div
                key={tab.id}
                className={`rounded-2xl border p-3 flex flex-col justify-between min-h-[104px] ${
                  tab.id === activeTab.id
                    ? 'border-blue-500 ring-1 ring-blue-500'
                    : isDark
                    ? 'border-slate-800 bg-slate-900'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTabId(tab.id);
                      setOmnibox(tab.url);
                      setShowTabSwitcher(false);
                    }}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="text-xs font-semibold truncate">{tab.title}</div>
                    <div className="text-[10px] opacity-60 truncate font-mono mt-0.5">
                      {tab.incognito ? 'Incognito' : tab.url || 'chrome://newtab'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => closeTab(tab.id)}
                    className="p-1 rounded-full hover:bg-slate-500/20 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : showBookmarksView !== 'none' ? (
        /* Bookmarks or History overlay */
        <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-500/15">
            <span className="text-xs font-bold capitalize">{showBookmarksView}</span>
            <button
              type="button"
              onClick={() => setShowBookmarksView('none')}
              className="text-xs text-blue-500 font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
          {(showBookmarksView === 'bookmarks' ? bookmarks : browsingHistory).length === 0 ? (
            <div className="text-xs opacity-60 text-center py-8">Nothing saved yet</div>
          ) : (
            (showBookmarksView === 'bookmarks' ? bookmarks : browsingHistory).map((item, i) => (
              <button
                key={`${item.url}-${i}`}
                type="button"
                onClick={() => openUrl(item.url)}
                className={`w-full p-2.5 rounded-xl border text-left cursor-pointer ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="text-xs font-semibold truncate">{item.title}</div>
                <div className="text-[10px] opacity-60 font-mono truncate">{item.url}</div>
              </button>
            ))
          )}
        </div>
      ) : activeTab.loading ? (
        /* Loading progress */
        <div className="flex-1 flex flex-col">
          <div className="h-0.5 w-full bg-blue-500/20 overflow-hidden">
            <div className="h-full w-2/3 bg-blue-500 animate-pulse" />
          </div>
          <div className="flex-1 flex items-center justify-center text-xs opacity-60">
            Loading {activeTab.url || activeTab.query}...
          </div>
        </div>
      ) : activeTab.error === 'ERR_INTERNET_DISCONNECTED' ? (
        /* Classic Offline Dino Screen */
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <WifiOff className="w-10 h-10 opacity-60 mb-3" />
          <div className="text-sm font-bold">No internet</div>
          <p className="text-xs opacity-70 mt-1 max-w-[220px]">
            Try turning off Airplane mode or reconnecting Wi-Fi / 5G in Quick Settings.
          </p>
          <div className="text-[10px] font-mono opacity-50 mt-3">
            ERR_INTERNET_DISCONNECTED
          </div>
        </div>
      ) : activeTab.mode === 'newtab' ? (
        /* Google Chrome New Tab Page */
        <div className="flex-1 overflow-y-auto emulator-scroll p-5 flex flex-col items-center">
          {activeTab.incognito ? (
            <div className="text-center mt-8 space-y-2 max-w-[240px]">
              <EyeOff className="w-10 h-10 mx-auto text-zinc-400" />
              <div className="text-base font-bold">You’ve gone Incognito</div>
              <p className="text-xs text-zinc-400">
                Pages you view in this tab won’t stick around in your Chrome history.
              </p>
            </div>
          ) : (
            <div className="w-full max-w-[300px] mt-6 space-y-6">
              <div className="text-center text-3xl font-bold tracking-tight select-none">
                <span className="text-blue-500">G</span>
                <span className="text-red-500">o</span>
                <span className="text-amber-400">o</span>
                <span className="text-blue-500">g</span>
                <span className="text-emerald-500">l</span>
                <span className="text-red-500">e</span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleOmniboxSubmit(omnibox);
                }}
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-full border ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-white'
                    : 'bg-slate-100 border-slate-200 text-slate-900'
                }`}
              >
                <Search className="w-4 h-4 opacity-60 shrink-0" />
                <input
                  type="text"
                  value={omnibox}
                  onChange={(e) => setOmnibox(e.target.value)}
                  placeholder="Search or type web address"
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </form>

              <div className="grid grid-cols-4 gap-2.5 pt-2">
                {SHORTCUTS.map((sc) => (
                  <button
                    key={sc.name}
                    type="button"
                    onClick={() => openUrl(sc.url)}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <div
                      className={`w-10 h-10 rounded-full ${sc.color} text-white text-xs font-bold flex items-center justify-center group-hover:scale-105 transition-transform`}
                    >
                      {sc.name.slice(0, 1)}
                    </div>
                    <span className="text-[10px] opacity-80 truncate max-w-[60px]">
                      {sc.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : activeTab.mode === 'search' ? (
        /* Live Web Search Results */
        <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-3">
          <div className="text-[11px] opacity-60">
            Live results for “{activeTab.query}” ({activeTab.searchResults.length})
          </div>
          {activeTab.error && (
            <div className="p-3 rounded-xl bg-amber-500/10 text-amber-500 text-xs">
              {activeTab.error}
            </div>
          )}
          {activeTab.searchResults.map((res, idx) => (
            <button
              key={`${res.url}-${idx}`}
              type="button"
              onClick={() => openUrl(res.url)}
              className={`w-full p-3 rounded-2xl border text-left cursor-pointer transition-colors ${
                isDark
                  ? 'bg-slate-900 border-slate-800 hover:border-blue-500/50'
                  : 'bg-slate-50 border-slate-200 hover:border-blue-500/50'
              }`}
            >
              <div className="text-[10px] opacity-60 flex items-center gap-1.5 truncate">
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">{res.source} · {res.url}</span>
              </div>
              <div className="text-xs font-bold text-blue-500 mt-1">{res.title}</div>
              <p className="text-[11px] opacity-80 mt-1 line-clamp-3 leading-relaxed">
                {res.snippet}
              </p>
            </button>
          ))}
        </div>
      ) : activeTab.mode === 'iframe' ? (
        /* Live Sandboxed Webpage View */
        <div className="flex-1 flex flex-col">
          <div className="px-3 py-1 bg-blue-500/10 text-blue-500 text-[10px] flex items-center justify-between">
            <span className="truncate">Live Web Proxy · {activeTab.url}</span>
            <button
              type="button"
              onClick={() => openUrl(activeTab.url, activeTab.id, true)}
              className="underline font-semibold cursor-pointer shrink-0 ml-2"
            >
              Reader mode
            </button>
          </div>
          <iframe
            src={`/api/chrome/frame?url=${encodeURIComponent(activeTab.url)}`}
            title={activeTab.title}
            sandbox="allow-forms"
            className="flex-1 w-full bg-white"
          />
        </div>
      ) : (
        /* Live Fetched Page Reader View */
        <div className="flex-1 overflow-y-auto emulator-scroll p-4 space-y-3">
          {activeTab.error ? (
            <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-xs space-y-2">
              <div className="font-bold text-rose-500">Could not load page</div>
              <div>{activeTab.error}</div>
              <button
                type="button"
                onClick={() => runSearch(activeTab.url)}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold cursor-pointer"
              >
                Search web for this address
              </button>
            </div>
          ) : activeTab.pageData ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-emerald-500">
                  HTTP {activeTab.pageData.status} · Reader
                </span>
                <button
                  type="button"
                  onClick={() => openUrl(activeTab.url, activeTab.id, false)}
                  className="text-[10px] text-blue-500 underline cursor-pointer"
                >
                  Full Web View
                </button>
              </div>
              <h1 className="text-base font-bold leading-snug">{activeTab.pageData.title}</h1>
              {activeTab.pageData.description && (
                <p className="text-xs opacity-75 leading-relaxed">
                  {activeTab.pageData.description}
                </p>
              )}
              {activeTab.pageData.headings.length > 0 && (
                <div className="space-y-1 pt-1">
                  {activeTab.pageData.headings.slice(0, 4).map((h, i) => (
                    <div key={i} className="text-xs font-semibold text-blue-500">
                      {h}
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-2.5">
                {activeTab.pageData.paragraphs.map((p, i) => (
                  <p key={i} className="text-xs leading-relaxed opacity-90">
                    {p}
                  </p>
                ))}
              </div>
              {activeTab.pageData.links.length > 0 && (
                <div className="pt-2 border-t border-slate-500/15 space-y-1.5">
                  <div className="text-[11px] font-semibold opacity-60">Page Links</div>
                  {activeTab.pageData.links.map((lnk, i) => (
                    <button
                      key={`${lnk.url}-${i}`}
                      type="button"
                      onClick={() => openUrl(lnk.url)}
                      className="block w-full text-left text-xs text-blue-500 hover:underline truncate cursor-pointer"
                    >
                      → {lnk.text}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* Chrome Bottom Navigation Strip */}
      <div className={`px-5 py-1.5 border-t flex items-center justify-between text-xs shrink-0 ${barBg}`}>
        <button
          type="button"
          disabled={activeTab.historyIndex <= 0}
          onClick={() => {
            if (activeTab.historyIndex > 0) {
              const target = activeTab.historyStack[activeTab.historyIndex - 1];
              updateTab(activeTab.id, (t) => ({ ...t, historyIndex: t.historyIndex - 1 }));
              openUrl(target);
            }
          }}
          className="p-1.5 rounded-full disabled:opacity-30 cursor-pointer"
          aria-label="Chrome Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={activeTab.historyIndex >= activeTab.historyStack.length - 1}
          onClick={() => {
            if (activeTab.historyIndex < activeTab.historyStack.length - 1) {
              const target = activeTab.historyStack[activeTab.historyIndex + 1];
              updateTab(activeTab.id, (t) => ({ ...t, historyIndex: t.historyIndex + 1 }));
              openUrl(target);
            }
          }}
          className="p-1.5 rounded-full disabled:opacity-30 cursor-pointer"
          aria-label="Chrome Forward"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (activeTab.mode === 'search') runSearch(activeTab.query);
            else if (activeTab.url) openUrl(activeTab.url);
          }}
          className="p-1.5 rounded-full cursor-pointer"
          aria-label="Reload"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
