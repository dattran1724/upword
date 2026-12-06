import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Loader2,
  LogOut,
  Plus,
  Volume2,
} from 'lucide-react';
import { playWordAudio } from '@upword/shared';

interface RecentWord {
  id: string;
  word: string;
  meaning_vi: string;
  part_of_speech: string;
  phonetic: string;
  audio_url?: string | null;
}

interface SessionResponse {
  success: boolean;
  session?: { user: { email?: string } };
  error?: string;
}

interface RecentResponse {
  success: boolean;
  data?: RecentWord[];
  error?: string;
}

interface AuthResponse {
  success: boolean;
  user?: { email?: string };
  error?: string;
}

interface SaveResponse {
  success: boolean;
  duplicate?: boolean;
  data?: { meaning_vi?: string };
  error?: string;
}

function sendBackground<T>(message: object): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response as T);
    });
  });
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [recentWords, setRecentWords] = useState<RecentWord[]>([]);
  const [quickWord, setQuickWord] = useState('');
  const [savingWord, setSavingWord] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  const loadRecentWords = useCallback(async () => {
    try {
      const response = await sendBackground<RecentResponse>({ type: 'GET_RECENT_VOCAB' });
      if (response.success) setRecentWords(response.data ?? []);
    } catch {
      setRecentWords([]);
    }
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const response = await sendBackground<SessionResponse>({ type: 'GET_SESSION' });
      if (response.success && response.session) {
        setUserEmail(response.session.user.email ?? '');
        await loadRecentWords();
      } else {
        setUserEmail('');
      }
    } catch {
      setUserEmail('');
    } finally {
      setLoading(false);
    }
  }, [loadRecentWords]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const response = await sendBackground<AuthResponse>({
        type: 'AUTH_SIGN_IN',
        payload: { email, password },
      });
      if (!response.success) {
        setAuthError(response.error ?? 'Không thể đăng nhập. Kiểm tra email và mật khẩu.');
        return;
      }
      setUserEmail(response.user?.email ?? email);
      setPassword('');
      await loadRecentWords();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Không thể kết nối với Supabase.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await sendBackground({ type: 'AUTH_SIGN_OUT' });
    setUserEmail('');
    setRecentWords([]);
  };

  const handleQuickSave = async (event: FormEvent) => {
    event.preventDefault();
    const word = quickWord.trim();
    if (!word) return;
    setSavingWord(true);
    setSaveMessage('Đang phân tích AI…');
    try {
      const response = await sendBackground<SaveResponse>({
        type: 'SAVE_VOCABULARY',
        payload: { word },
      });
      if (response.success) {
        setSaveMessage(response.duplicate
          ? `Từ ${word} đã có trong kho — Đã cập nhật ngữ cảnh mới & đẩy vào mục Từ tử huyệt để ôn lại!`
          : `Đã lưu: ${word}${response.data?.meaning_vi ? ` - ${response.data.meaning_vi}` : ''}`);
        setQuickWord('');
        await loadRecentWords();
      } else {
        setSaveMessage(response.error ?? 'Không thể lưu từ này.');
      }
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Không thể kết nối.');
    } finally {
      setSavingWord(false);
    }
  };

  const openWebApp = () => {
    chrome.tabs.create({ url: import.meta.env.VITE_WEB_APP_URL || 'http://localhost:5173' });
  };

  if (loading) {
    return (
      <main className="flex h-[480px] items-center justify-center bg-slate-50" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </main>
    );
  }

  if (!userEmail) {
    return (
      <main className="h-[480px] overflow-y-auto bg-slate-50 p-5">
        <header className="mb-7 flex items-center gap-2.5 border-b border-slate-200 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900">UpWORD</h1>
            <p className="text-xs text-slate-500">Vocabulary Saver</p>
          </div>
        </header>

        <h2 className="mb-1 text-xl font-bold text-slate-900">Chào mừng trở lại</h2>
        <p className="mb-6 text-sm leading-relaxed text-slate-500">Đăng nhập để đồng bộ từ vựng trên mọi trang web.</p>

        <form onSubmit={handleSignIn} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-slate-700">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-slate-700">Mật khẩu</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={6}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </div>

          {authError && (
            <div role="alert" className="flex gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary-hover disabled:opacity-60"
          >
            {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {authLoading ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>

        <button type="button" onClick={openWebApp} className="mx-auto mt-5 flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover">
          Chưa có tài khoản? Đăng ký tại WebApp
          <ExternalLink className="h-3 w-3" />
        </button>
      </main>
    );
  }

  return (
    <main className="h-[480px] overflow-y-auto bg-slate-50 p-4">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-white">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-slate-900">UpWORD</h1>
            <p className="max-w-[210px] truncate text-[11px] text-slate-500">{userEmail}</p>
          </div>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={openWebApp} aria-label="Mở WebApp" title="Mở WebApp" className="rounded-lg p-2 text-sky-600 hover:bg-sky-50">
            <ExternalLink className="h-4 w-4" />
          </button>
          <button type="button" onClick={handleSignOut} aria-label="Đăng xuất" title="Đăng xuất" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <button
        type="button"
        onClick={openWebApp}
        className="mb-3 flex w-full items-center justify-between rounded-xl border border-sky-100 bg-sky-50 px-3 py-2.5 text-left text-xs font-semibold text-sky-700"
      >
        Mở ôn tập / kiểm tra trên WebApp
        <ExternalLink className="h-4 w-4" />
      </button>

      <form onSubmit={handleQuickSave} className="mb-3 flex gap-2">
        <label htmlFor="quick-word" className="sr-only">Từ cần lưu</label>
        <input
          id="quick-word"
          name="word"
          value={quickWord}
          onChange={(event) => setQuickWord(event.target.value)}
          placeholder="Thêm từ nhanh…"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
        <button type="submit" disabled={savingWord || !quickWord.trim()} aria-label="Thêm từ" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white hover:bg-primary-hover disabled:opacity-50">
          {savingWord ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </button>
      </form>
      {saveMessage && (
        <p
          aria-live="polite"
          className={`mb-3 rounded-lg px-2.5 py-2 text-xs ${
            saveMessage.startsWith('Từ ')
              ? 'bg-amber-50 text-amber-800'
              : 'text-slate-600'
          }`}
        >
          {saveMessage}
        </p>
      )}

      <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
        <BookOpen className="h-3.5 w-3.5" />
        Từ vừa lưu gần đây
      </div>

      {recentWords.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
          Chưa có từ nào được lưu.
        </div>
      ) : (
        <ul className="space-y-2">
          {recentWords.map((word) => (
            <li key={word.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-900">{word.word}</div>
                <div className="truncate text-xs text-slate-500">{word.meaning_vi}</div>
              </div>
              <button type="button" onClick={() => void playWordAudio(word.word, word.audio_url)} aria-label={`Phát âm ${word.word}`} className="shrink-0 rounded-lg p-2 text-sky-600 hover:bg-sky-50">
                <Volume2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
