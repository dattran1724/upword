import { useState, useEffect, useCallback, startTransition, ViewTransition } from 'react';
import { Link } from 'react-router-dom';
import { Volume2, CheckCircle2, Loader2, Keyboard } from 'lucide-react';
import {
  fetchDueVocabularies,
  fetchVocabularies,
  fetchVocabulariesByRating,
  updateSRSProgress,
} from '../lib/api';
import { calculateNextReview, playWordAudio } from '@upword/shared';
import type { VocabularyItem, ReviewRating } from '@upword/shared';

type ReviewMode = 'all' | 'due' | ReviewRating;

const REVIEW_MODES: { value: ReviewMode; label: string; activeClass: string }[] = [
  { value: 'all', label: 'Toàn bộ', activeClass: 'bg-sky-600 text-white' },
  { value: 'due', label: 'Đến hạn', activeClass: 'bg-primary-500 text-white' },
  { value: 'again', label: 'Again', activeClass: 'bg-rose-500 text-white' },
  { value: 'hard', label: 'Hard', activeClass: 'bg-amber-500 text-white' },
  { value: 'good', label: 'Good', activeClass: 'bg-emerald-500 text-white' },
  { value: 'easy', label: 'Easy', activeClass: 'bg-indigo-500 text-white' },
];

function ReviewModeSelector({
  mode,
  onChange,
}: {
  mode: ReviewMode;
  onChange: (mode: ReviewMode) => void;
}) {
  return (
    <nav
      aria-label="Chọn nhóm từ để ôn"
      className="mx-auto mb-6 flex w-full max-w-2xl flex-wrap justify-center gap-2"
    >
      {REVIEW_MODES.map(({ value, label, activeClass }) => (
        <button
          type="button"
          key={value}
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            mode === value
              ? `${activeClass} border-transparent shadow-sm`
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

function getModeLabel(mode: ReviewMode): string {
  return REVIEW_MODES.find((item) => item.value === mode)?.label ?? 'Ôn tập';
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = error.message;
    if (typeof message === 'string') return message;
  }
  return fallback;
}

interface RatingBtnProps {
  label: string;
  hotkey: string;
  daysUntil: number;
  onClick: () => void;
  color: string;
  bg: string;
  border: string;
  disabled?: boolean;
}

function RatingButton({ label, hotkey, daysUntil, onClick, color, bg, border, disabled }: RatingBtnProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex flex-col items-center gap-1 px-4 py-3 rounded-xl ${bg} border ${border} ${color} text-sm font-semibold transition hover:opacity-90 disabled:opacity-40 min-w-[72px]`}
    >
      <span>{label}</span>
      <span className="text-[11px] font-normal opacity-70 tabular">
        +{daysUntil}ng
      </span>
      <kbd className="text-[10px] opacity-50 font-mono bg-white/50 px-1 py-0.5 rounded">{hotkey}</kbd>
    </button>
  );
}

function HighlightWord({ sentence, word }: { sentence: string; word: string }) {
  if (!sentence || !word) return <span className="italic">{sentence}</span>;
  const regex = new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  const parts = sentence.split(regex);
  return (
    <span className="italic text-slate-600">
      {parts.map((part, i) =>
        regex.test(part) ? (
          <mark key={i} className="bg-primary-100 text-primary-800 rounded px-0.5 font-semibold not-italic">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </span>
  );
}

export default function ReviewPage() {
  const [queue, setQueue] = useState<VocabularyItem[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(false);
  const [done, setDone] = useState(false);
  const [mode, setMode] = useState<ReviewMode>('due');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = mode === 'all'
        ? await fetchVocabularies()
        : mode === 'due'
          ? await fetchDueVocabularies()
          : await fetchVocabulariesByRating(mode);
      setQueue(data);
      setIndex(0);
      setFlipped(false);
      setDone(data.length === 0);
    } catch (error) {
      setQueue([]);
      setDone(false);
      setLoadError(getErrorMessage(error, 'Không thể tải danh sách ôn tập.'));
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => { void load(); }, [load]);

  const current = queue[index];

  const flip = useCallback(() => {
    startTransition(() => setFlipped((f) => !f));
  }, []);

  const handleRate = useCallback(async (r: ReviewRating) => {
    if (!current || rating) return;
    setRating(true);
    try {
      const result = calculateNextReview(
        { repetitions: current.repetitions, interval: current.interval, easeFactor: current.ease_factor },
        r
      );
      await updateSRSProgress(current.id, {
        repetitions: result.repetitions,
        interval: result.interval,
        ease_factor: result.easeFactor,
        next_review_at: result.nextReviewAt,
        last_rating: r,
      });
      setSaveError('');
    } catch (error) {
      setSaveError(getErrorMessage(error, 'Không thể lưu kết quả ôn tập.'));
      return;
    } finally {
      setRating(false);
    }

    startTransition(() => {
      if (index + 1 >= queue.length) {
        setDone(true);
      } else {
        setIndex((i) => i + 1);
        setFlipped(false);
      }
    });
  }, [current, index, queue.length, rating]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') { e.preventDefault(); flip(); }
      if (flipped) {
        if (e.key === '1') void handleRate('again');
        if (e.key === '2') void handleRate('hard');
        if (e.key === '3') void handleRate('good');
        if (e.key === '4') void handleRate('easy');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [flip, flipped, handleRate]);

  // Precompute next review previews
  const getPreview = (r: ReviewRating) => {
    if (!current) return 1;
    const res = calculateNextReview(
      { repetitions: current.repetitions, interval: current.interval, easeFactor: current.ease_factor },
      r
    );
    return res.interval;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <main className="min-h-screen p-6 lg:p-8">
        <ReviewModeSelector mode={mode} onChange={setMode} />
        <div role="alert" className="mx-auto max-w-2xl rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p>Không tải được nhóm “{getModeLabel(mode)}”: {loadError}</p>
          <button type="button" onClick={() => void load()} className="mt-3 font-semibold underline">
            Thử lại
          </button>
        </div>
      </main>
    );
  }

  if (done) {
    return (
      <main className="min-h-screen p-6 lg:p-8">
        <ReviewModeSelector mode={mode} onChange={setMode} />
        <div className="flex flex-col items-center justify-center gap-6 py-10">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-50">
            <CheckCircle2 className="h-8 w-8 text-primary-500" />
          </div>
          <div className="text-center">
            <h2 className="mb-2 text-2xl font-bold text-slate-900">
              {mode === 'all'
                ? 'Đã ôn hết toàn bộ kho từ!'
                : mode === 'due'
                  ? 'Hoàn thành phiên ôn tập!'
                  : `Đã ôn hết nhóm ${getModeLabel(mode)}!`}
            </h2>
            <p className="text-sm text-slate-500">
              {mode === 'all'
                ? `Bạn đã ôn xong ${queue.length} từ trong kho.`
                : mode === 'due'
                  ? `Bạn đã ôn xong tất cả ${queue.length} từ đến hạn hôm nay.`
                  : `Không còn từ nào trong nhóm ${getModeLabel(mode)}. Hãy chọn nhóm khác hoặc quay lại sau khi phân loại thêm.`}
            </p>
          </div>
          <div className="flex gap-3">
            <Link to="/vocab" className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
              Về kho từ vựng
            </Link>
            <button type="button" onClick={() => void load()} className="rounded-xl bg-primary-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-600">
              Làm mới
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!current) return null;

  return (
    <ViewTransition enter="fade-in" exit="fade-out" default="none">
    <div className="min-h-screen flex flex-col p-6 lg:p-8">
      <ReviewModeSelector mode={mode} onChange={setMode} />
      {saveError && (
        <p role="alert" className="mx-auto mb-4 w-full max-w-2xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {saveError}
        </p>
      )}
      {/* Progress bar */}
      <div className="max-w-2xl mx-auto w-full mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-slate-600">
            {mode === 'all' ? 'Ôn toàn bộ kho từ' : `Ôn nhóm: ${getModeLabel(mode)}`}
          </span>
          <span className="text-sm tabular font-semibold text-slate-900">{index + 1} / {queue.length}</span>
        </div>
        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-primary-500 rounded-full transition-all duration-500"
            style={{ width: `${((index) / queue.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Flashcard */}
      <div className="max-w-2xl mx-auto w-full flex-1 flex flex-col items-center justify-center">
        <ViewTransition update="auto" default="none">
        <div
          className="card-scene w-full cursor-pointer select-none"
          style={{ height: 360 }}
          onClick={flip}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.code === 'Enter') flip(); }}
          aria-label="Nhấn để lật thẻ"
        >
          <div className={`card-inner ${flipped ? 'flipped' : ''}`}>
            {/* Front face */}
            <div className="card-face bg-white rounded-2xl border border-slate-100 shadow-card p-8 flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Mặt trước</div>
                  <h2 className="text-4xl font-extrabold text-slate-900 mb-2">{current.word}</h2>
                  {current.phonetic && (
                    <div className="text-base text-slate-500 font-mono">{current.phonetic}</div>
                  )}
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); void playWordAudio(current.word, current.audio_url); }}
                  className="p-2.5 rounded-xl bg-sky-50 text-sky-600 hover:bg-sky-100 transition flex-shrink-0"
                  title="Phát âm"
                  aria-label={`Phát âm từ ${current.word}`}
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              </div>

              {current.context_sentence && (
                <div className="mt-auto bg-slate-50 rounded-xl p-4 border border-slate-100">
                  <p className="text-sm leading-relaxed">
                    <HighlightWord sentence={current.context_sentence} word={current.word} />
                  </p>
                </div>
              )}

              <div className="flex items-center justify-center mt-4 gap-1.5 text-xs text-slate-400">
                <Keyboard className="w-3.5 h-3.5" />
                <span>Space để lật thẻ</span>
              </div>
            </div>

            {/* Back face */}
            <div className="card-face card-face-back bg-white rounded-2xl border border-slate-100 shadow-card p-8 flex flex-col gap-4 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Mặt sau</div>

              <div>
                <div className="text-xs font-semibold text-primary-600 uppercase tracking-wider mb-1">Nghĩa tiếng Việt</div>
                <div className="text-xl font-bold text-slate-900">{current.meaning_vi}</div>
              </div>

              {current.toeic_context_meaning && (
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Ngữ cảnh TOEIC</div>
                  <p className="text-sm text-slate-700 leading-relaxed">{current.toeic_context_meaning}</p>
                </div>
              )}

              {current.word_family && current.word_family.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Từ cùng họ</div>
                  <div className="flex flex-wrap gap-1.5">
                    {current.word_family.map((wf) => (
                      <span key={wf.word} className="px-2.5 py-1 rounded-xl bg-slate-50 text-xs font-medium border border-slate-200 text-slate-700">
                        {wf.word} <span className="text-slate-400">({wf.pos})</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {current.collocations && current.collocations.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Cụm từ</div>
                  <div className="flex flex-wrap gap-1.5">
                    {current.collocations.map((c) => (
                      <span key={c} className="px-2.5 py-1 rounded-xl bg-sky-50 text-xs font-medium border border-sky-100 text-sky-700">{c}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        </ViewTransition>

        {/* Rating buttons — only visible after flip */}
        <div className={`mt-6 transition-all duration-300 ${flipped ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'}`}>
          <p className="text-center text-xs text-slate-400 mb-3 flex items-center justify-center gap-1">
            <Keyboard className="w-3.5 h-3.5" /> Phím 1–4 để đánh giá
          </p>
          <div className="flex gap-2 flex-wrap justify-center">
            <RatingButton label="Again" hotkey="1" daysUntil={getPreview('again')} onClick={() => void handleRate('again')}
              color="text-review-again" bg="bg-review-againBg" border="border-rose-200" disabled={rating} />
            <RatingButton label="Hard" hotkey="2" daysUntil={getPreview('hard')} onClick={() => void handleRate('hard')}
              color="text-review-hard" bg="bg-review-hardBg" border="border-amber-200" disabled={rating} />
            <RatingButton label="Good" hotkey="3" daysUntil={getPreview('good')} onClick={() => void handleRate('good')}
              color="text-review-good" bg="bg-review-goodBg" border="border-emerald-200" disabled={rating} />
            <RatingButton label="Easy" hotkey="4" daysUntil={getPreview('easy')} onClick={() => void handleRate('easy')}
              color="text-review-easy" bg="bg-review-easyBg" border="border-indigo-200" disabled={rating} />
          </div>
        </div>
      </div>
    </div>
    </ViewTransition>
  );
}
