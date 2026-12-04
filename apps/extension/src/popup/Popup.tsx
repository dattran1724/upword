/**
 * Popup — Auth-aware UI for the UpWORD Chrome Extension.
 *
 * States:
 * 1. Loading — checking session via background worker
 * 2. Unauthenticated — email/password sign-in form
 * 3. Authenticated — 5 most recent saved words + open WebApp link + sign out
 */

import { useState, useEffect, useCallback } from 'react';
import {
  ExternalLink,
  BookOpen,
  LogOut,
  Volume2,
  Loader2,
  BookmarkPlus,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { playWordAudio } from '@upword/shared';

// ─── Types ────────────────────────────────────────────────────────────────────

interface RecentWord {
  id: string;
  word: string;
  meaning_vi: string;
  part_of_speech: string;
  phonetic: string;
  audio_url?: string | null;
}

type PopupState = 'loading' | 'unauthenticated' | 'authenticated';

// ─── Message helper ───────────────────────────────────────────────────────────

function sendBg<T>(message: object): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response as T);
      }
    });
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Popup() {
  const [popupState, setPopupState] = useState<PopupState>('loading');
  const [userEmail, setUserEmail] = useState('');
  const [recentWords, setRecentWords] = useState<RecentWord[]>([]);

  // Auth form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // ── On mount: check session ──────────────────────────────────────────────
  const checkSession = useCallback(async () => {
    try {
      const res = await sendBg<{ success: boolean; session?: { user: { email: string } } }>(
        { type: 'GET_SESSION' }
      );
      if (res.success && res.session) {
        setUserEmail(res.session.user.email ?? '');
        setPopupState('authenticated');
        loadRecentWords();
      } else {
        setPopupState('unauthenticated');
      }
    } catch {
      setPopupState('unauthenticated');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const loadRecentWords = async () => {
    try {
      const res = await sendBg<{ success: boolean; data?: RecentWord[] }>(
        { type: 'GET_RECENT_VOCAB' }
      );
      if (res.success && res.data) {
        setRecentWords(res.data);
      }
    } catch {
      // Silently fail — recent words are non-critical
    }
  };

  // ── Auth handlers ────────────────────────────────────────────────────────
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');

    try {
      const res = await sendBg<{ success: boolean; error?: string; user?: { email: string } }>(
        { type: 'AUTH_SIGN_IN', payload: { email, password } }
      );
      if (res.success) {
        setAuthSuccess('Đăng nhập thành công!');
        setUserEmail(res.user?.email ?? email);
        setTimeout(() => {
          setPopupState('authenticated');
          loadRecentWords();
        }, 800);
      } else {
        setAuthError(res.error ?? 'Đăng nhập thất bại. Kiểm tra lại email / mật khẩu.');
      }
    } catch (err) {
      setAuthError(`Lỗi kết nối: ${String(err)}`);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await sendBg({ type: 'AUTH_SIGN_OUT' });
    setUserEmail('');
    setRecentWords([]);
    setPopupState('unauthenticated');
  };

  const openWebApp = () => {
    const url = import.meta.env.VITE_WEB_APP_URL || 'http://localhost:5173';
    chrome.tabs.create({ url });
  };

  // ─── Renders ──────────────────────────────────────────────────────────────

  if (popupState === 'loading') {
    return (
      <div className="flex items-center justify-center h-full" style={{ minHeight: 160 }}>
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (popupState === 'unauthenticated') {
    return (
      <div className="p-5 flex flex-col gap-4">
        {/* Logo */}
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
            <span className="text-white font-bold text-sm">U</span>
          </div>
          <div>
            <div className="font-bold text-slate-900 text-sm leading-tight">UpWORD</div>
            <div className="text-[11px] text-slate-400">TOEIC Vocabulary Saver</div>
          </div>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          Đăng nhập để bôi đen từ bất kỳ trang web nào và lưu ngay vào kho từ vựng của bạn.
        </p>

        {/* Sign-in form */}
        <form onSubmit={handleSignIn} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-slate-600">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition text-slate-900 bg-white placeholder:text-slate-400"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-slate-600">Mật khẩu</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="••••••••"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition text-slate-900 bg-white placeholder:text-slate-400"
            />
          </div>

          {authError && (
            <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 rounded-xl px-3 py-2">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{authError}</span>
            </div>
          )}
          {authSuccess && (
            <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{authSuccess}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="w-full bg-primary text-white rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-primary-hover transition disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {authLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {authLoading ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>

        <div className="text-center">
          <button
            onClick={openWebApp}
            className="text-xs text-primary hover:text-primary-hover font-medium flex items-center gap-1 mx-auto transition"
          >
            Chưa có tài khoản? Đăng ký tại WebApp
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  // ── Authenticated ──────────────────────────────────────────────────────────
  return (
    <div className="p-4 flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-primary flex items-center justify-center">
            <span className="text-white font-bold text-xs">U</span>
          </div>
          <div>
            <div className="font-bold text-slate-900 text-sm leading-tight">UpWORD</div>
            <div className="text-[10px] text-slate-400 truncate max-w-[130px]">{userEmail}</div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={openWebApp}
            title="Mở WebApp UpWORD"
            className="p-1.5 rounded-lg text-primary hover:bg-emerald-50 transition"
          >
            <ExternalLink className="w-4 h-4" />
          </button>
          <button
            onClick={handleSignOut}
            title="Đăng xuất"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-slate-100" />

      {/* Hint */}
      <div className="flex items-start gap-2 bg-emerald-50 rounded-xl px-3 py-2.5">
        <BookmarkPlus className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <p className="text-[11px] text-emerald-800 leading-relaxed">
          Bôi đen từ bất kỳ trang web nào → nhấn <strong>Lưu vào UpWORD</strong> để ghi nhớ kèm ngữ cảnh.
        </p>
      </div>

      {/* Recent words */}
      <div>
        <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          Từ vừa lưu gần đây
        </div>

        {recentWords.length === 0 ? (
          <div className="text-center py-4 text-xs text-slate-400">
            Chưa có từ nào được lưu.<br />Hãy bôi đen từ bất kỳ trang web nào!
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {recentWords.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-white rounded-xl border border-slate-100 hover:border-slate-200 transition group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-900 text-sm">{item.word}</span>
                    {item.part_of_speech && (
                      <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-600 uppercase tracking-wide">
                        {item.part_of_speech}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{item.meaning_vi}</div>
                </div>
                <button
                  onClick={() => playWordAudio(item.word, item.audio_url)}
                  title="Phát âm"
                  className="shrink-0 p-1 rounded-lg text-slate-300 group-hover:text-primary hover:bg-emerald-50 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Footer */}
      <div className="pt-1 text-center">
        <button
          onClick={openWebApp}
          className="text-[11px] text-primary hover:text-primary-hover font-medium flex items-center gap-1 mx-auto transition"
        >
          Mở kho từ vựng & luyện tập
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
