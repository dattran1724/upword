import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  Clock3,
  Flame,
  Keyboard,
  Loader2,
  MessageCircle,
  RotateCcw,
  Target,
  Volume2,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  chunkVocabList,
  getLast48hVocab,
  getTodayVocabCount,
  getTopWrongVocab,
  generateSprintQuestions,
  playWordAudio,
} from '@upword/shared';
import type { SprintQuestion, SprintQuestionType, VocabularyItem } from '@upword/shared';
import { adjustWrongCount, fetchVocabularies } from '../lib/api';

type Screen = 'dashboard' | 'drill' | 'summary';
type RunMode = 'hot' | 'all' | 'meaning' | 'wrong' | 'retry' | 'stage';

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: 'emerald' | 'sky' | 'rose';
}

function StatCard({ icon: Icon, label, value, tone }: StatCardProps) {
  const styles = {
    emerald: 'bg-emerald-50 text-emerald-700',
    sky: 'bg-sky-50 text-sky-700',
    rose: 'bg-rose-50 text-rose-700',
  };

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${styles[tone]}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <p className="tabular-nums text-2xl font-bold text-slate-900">{value}</p>
      </div>
    </div>
  );
}

function uniqueWords(words: VocabularyItem[]): VocabularyItem[] {
  const seen = new Set<string>();
  return words.filter((vocab) => {
    if (seen.has(vocab.id)) return false;
    seen.add(vocab.id);
    return true;
  });
}

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

function getContextSentence(vocab: VocabularyItem): string {
  return vocab.context_sentence?.trim()
    || `The team discussed ${vocab.word} during the business meeting.`;
}

function getCompletedStages(): number[] {
  try {
    const stored = sessionStorage.getItem('upword-completed-sprint-stages');
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) && parsed.every(Number.isInteger) ? parsed : [];
  } catch {
    return [];
  }
}

export default function SprintPage() {
  const [vocabularies, setVocabularies] = useState<VocabularyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [showAllOptions, setShowAllOptions] = useState(false);
  const [stageCompleted, setStageCompleted] = useState<number[]>(getCompletedStages);

  const [screen, setScreen] = useState<Screen>('dashboard');
  const [runMode, setRunMode] = useState<RunMode>('all');
  const [questions, setQuestions] = useState<SprintQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [answered, setAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [wrongWords, setWrongWords] = useState<VocabularyItem[]>([]);
  const [correctCount, setCorrectCount] = useState(0);
  const [remainingMs, setRemainingMs] = useState(10_000);
  const [savingQuestionIds, setSavingQuestionIds] = useState<string[]>([]);
  const [actionError, setActionError] = useState('');

  const answerInputRef = useRef<HTMLInputElement>(null);
  const answeredRef = useRef(false);
  const startedAtRef = useRef(0);
  const elapsedTotalRef = useRef(0);
  const advanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitRef = useRef<(
    value: string,
    reason?: 'answer' | 'timeout' | 'skip',
  ) => void>(() => undefined);
  const advanceRef = useRef<() => void>(() => undefined);
  const playedQuestionRef = useRef<string | null>(null);
  const playedFeedbackRef = useRef<string | null>(null);
  const currentQuestion = questions[questionIndex];
  const savingCount = Boolean(
    currentQuestion && savingQuestionIds.includes(currentQuestion.id),
  );
  const timeLimitMs = currentQuestion?.type === 'fast_meaning_quiz' ? 5000 : 10_000;

  const loadVocabularies = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setVocabularies(await fetchVocabularies());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Không thể tải kho từ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVocabularies();
  }, [loadVocabularies]);

  useEffect(() => () => {
    if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
  }, []);

  const todayCount = useMemo(() => getTodayVocabCount(vocabularies), [vocabularies]);
  const last48h = useMemo(() => getLast48hVocab(vocabularies), [vocabularies]);
  const topWrong = useMemo(() => getTopWrongVocab(vocabularies), [vocabularies]);
  const stages = useMemo(() => chunkVocabList(vocabularies, 30), [vocabularies]);

  const beginRun = useCallback((words: VocabularyItem[], mode: RunMode, stageIndex?: number) => {
    if (!words.length) {
      setActionError('Chưa có từ nào trong danh sách này. Hãy lưu thêm từ trước.');
      return;
    }
    const orderedWords = mode === 'wrong' ? words : shuffle(words);
    const questionType: SprintQuestionType | 'mixed' = mode === 'hot'
      ? 'cloze_typing'
      : mode === 'meaning'
        ? 'fast_meaning_quiz'
        : 'mixed';
    const nextQuestions = generateSprintQuestions(orderedWords, questionType);

    if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
    setActionError('');
    setRunMode(mode);
    setQuestions(nextQuestions);
    setQuestionIndex(0);
    setAnswer('');
    setAnswered(false);
    setIsCorrect(false);
    setTimedOut(false);
    setSkipped(false);
    setWrongWords([]);
    setCorrectCount(0);
    setRemainingMs(questionType === 'fast_meaning_quiz' ? 5000 : 10_000);
    elapsedTotalRef.current = 0;
    if (mode === 'stage' && stageIndex !== undefined) {
      setRunMode('stage');
      setActionError('');
      sessionStorage.setItem('upword-current-sprint-stage', String(stageIndex));
    } else {
      sessionStorage.removeItem('upword-current-sprint-stage');
    }
    setScreen('drill');
  }, []);

  const advanceQuestion = useCallback(() => {
    if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
    if (questionIndex + 1 >= questions.length) {
      const currentStage = sessionStorage.getItem('upword-current-sprint-stage');
      if (runMode === 'stage' && currentStage !== null) {
        const stageIndex = Number(currentStage);
        const completed = new Set(getCompletedStages());
        completed.add(stageIndex);
        const nextCompleted = [...completed].sort((a, b) => a - b);
        sessionStorage.setItem('upword-completed-sprint-stages', JSON.stringify(nextCompleted));
        setStageCompleted(nextCompleted);
        sessionStorage.removeItem('upword-current-sprint-stage');
      }
      setScreen('summary');
      return;
    }
    setQuestionIndex((index) => index + 1);
    setAnswer('');
    setAnswered(false);
    answeredRef.current = false;
    setIsCorrect(false);
    setTimedOut(false);
    setSkipped(false);
    setRemainingMs(10_000);
    setActionError('');
  }, [questionIndex, questions.length, runMode]);

  useEffect(() => {
    advanceRef.current = advanceQuestion;
  }, [advanceQuestion]);

  const submitAnswer = useCallback(async (
    rawAnswer: string,
    reason: 'answer' | 'timeout' | 'skip' = 'answer',
  ) => {
    if (!currentQuestion || answeredRef.current) return;
    answeredRef.current = true;
    setAnswered(true);
    setSavingQuestionIds((ids) => [...ids, currentQuestion.id]);
    setTimedOut(reason === 'timeout');
    setSkipped(reason === 'skip');

    const elapsed = startedAtRef.current ? Math.max(0, performance.now() - startedAtRef.current) : 0;
    elapsedTotalRef.current += elapsed;
    const normalizedAnswer = rawAnswer.trim().toLowerCase().replace(/\s+/g, ' ');
    const normalizedCorrect = currentQuestion.correctAnswer.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = reason === 'answer' && normalizedAnswer === normalizedCorrect;
    setIsCorrect(correct);
    setAnswer(rawAnswer);

    if (correct) {
      advanceTimeoutRef.current = setTimeout(() => advanceRef.current(), 1500);
    }

    try {
      if (!correct) {
        setWrongWords((words) => uniqueWords([...words, currentQuestion.vocab]));
        await adjustWrongCount(currentQuestion.vocab.id, 1);
      } else {
        setCorrectCount((count) => count + 1);
        if (runMode === 'wrong') {
          await adjustWrongCount(currentQuestion.vocab.id, -1);
        }
      }
      setVocabularies((items) => items.map((item) => {
        if (item.id !== currentQuestion.vocab.id) return item;
        const change = correct && runMode === 'wrong' ? -1 : correct ? 0 : 1;
        return { ...item, wrong_count: Math.max(0, (item.wrong_count ?? 0) + change) };
      }));
    } catch (error) {
      setActionError(error instanceof Error ? `Không lưu được điểm yếu: ${error.message}` : 'Không lưu được điểm yếu.');
    } finally {
      setSavingQuestionIds((ids) => ids.filter((id) => id !== currentQuestion.id));
    }

  }, [currentQuestion, runMode]);

  useEffect(() => {
    submitRef.current = (value, reason) => {
      void submitAnswer(value, reason);
    };
  }, [submitAnswer]);

  useEffect(() => {
    if (screen !== 'drill' || !currentQuestion) return;
    answeredRef.current = false;
    startedAtRef.current = performance.now();
    setRemainingMs(currentQuestion.type === 'fast_meaning_quiz' ? 5000 : 10_000);
    if (currentQuestion.type !== 'fast_meaning_quiz') answerInputRef.current?.focus();
    if (currentQuestion.type === 'audio_dictation' || currentQuestion.type === 'fast_meaning_quiz') {
      const questionKey = `${questionIndex}:${currentQuestion.vocab.id}`;
      if (playedQuestionRef.current !== questionKey) {
        playedQuestionRef.current = questionKey;
        void playWordAudio(currentQuestion.vocab.word, currentQuestion.vocab.audio_url);
      }
    }
  }, [screen, questionIndex, currentQuestion]);

  useEffect(() => {
    if (screen !== 'drill' || !answered || !currentQuestion) return;
    const questionKey = `${questionIndex}:${currentQuestion.vocab.id}`;
    if (playedFeedbackRef.current === questionKey) return;
    playedFeedbackRef.current = questionKey;
    void playWordAudio(currentQuestion.vocab.word, currentQuestion.vocab.audio_url);
  }, [screen, answered, questionIndex, currentQuestion]);

  useEffect(() => {
    if (screen !== 'drill' || !timerEnabled || answered) return;
    const timerStartedAt = performance.now();
    const intervalId = window.setInterval(() => {
      const nextRemaining = Math.max(0, timeLimitMs - (performance.now() - timerStartedAt));
      setRemainingMs(nextRemaining);
      if (nextRemaining <= 0) {
        window.clearInterval(intervalId);
        submitRef.current('', 'timeout');
      }
    }, 40);
    return () => window.clearInterval(intervalId);
  }, [screen, questionIndex, timerEnabled, answered, timeLimitMs]);

  useEffect(() => {
    if (screen !== 'drill' || currentQuestion?.type !== 'audio_dictation') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && (event.key === 'Control' || event.key.toLowerCase() === 'r')) {
        event.preventDefault();
        void playWordAudio(currentQuestion.vocab.word, currentQuestion.vocab.audio_url);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen, currentQuestion]);

  const handleAnswerSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!answer.trim() || savingCount) return;
    void submitAnswer(answer);
  };

  useEffect(() => {
    if (screen !== 'drill') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !answeredRef.current) {
        event.preventDefault();
        submitRef.current('', 'skip');
      } else if (event.key === 'Enter' && answeredRef.current) {
        event.preventDefault();
        advanceRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen]);

  const retryWrongWords = () => {
    beginRun(wrongWords, 'retry');
  };

  const timerColor = remainingMs <= timeLimitMs * 0.3
    ? 'bg-rose-500'
    : remainingMs <= timeLimitMs * 0.6
      ? 'bg-amber-500'
      : 'bg-primary-500';

  const startFastMeaningRun = () => beginRun(vocabularies, 'meaning');

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
        <span className="sr-only">Đang tải kho từ…</span>
      </div>
    );
  }

  if (screen === 'dashboard') {
    return (
      <main className="mx-auto max-w-6xl px-5 py-8 pb-24 md:px-8 md:pb-10">
        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
              <Zap className="h-3.5 w-3.5" />
              Ôn tập tập trung
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Cấp tốc</h1>
            <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">
              Dò mặt chữ, luyện nghe và xử lý dứt điểm những từ còn dễ nhầm.
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-3 self-start rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:self-auto">
            <span className="text-sm font-semibold text-slate-800">Áp lực phòng thi</span>
            <span className="text-xs text-slate-500">(10 giây gõ/nghe · 5 giây nghĩa)</span>
            <input
              type="checkbox"
              checked={timerEnabled}
              onChange={(event) => setTimerEnabled(event.target.checked)}
              className="peer sr-only"
              aria-label="Bật đồng hồ đếm ngược cho mỗi câu"
            />
            <span className={`relative h-6 w-11 rounded-full transition-colors ${timerEnabled ? 'bg-primary-500' : 'bg-slate-300'} after:absolute after:left-1 after:top-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform ${timerEnabled ? 'after:translate-x-5' : ''}`} aria-hidden="true" />
          </label>
        </header>

        {loadError && (
          <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <span>{loadError}</span>
            <button type="button" onClick={() => void loadVocabularies()} className="font-semibold underline">Thử lại</button>
          </div>
        )}
        {actionError && (
          <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{actionError}</div>
        )}

        <section aria-label="Thống kê kho từ" className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard icon={CheckCircle2} label="Đã nạp hôm nay" value={todayCount} tone="emerald" />
          <StatCard icon={Target} label="Tổng kho từ hiện có" value={vocabularies.length} tone="sky" />
          <StatCard icon={Flame} label="Từ tử huyệt cần xử lý" value={topWrong.length} tone="rose" />
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <article className="flex flex-col rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Clock3 className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">Dò nóng 48h gần nhất</h2>
            <p className="mt-1 flex-1 text-sm leading-6 text-slate-600">
              Gõ lại toàn bộ từ mới lưu trong 48 giờ qua. Chỉ luyện nhớ mặt chữ, không có trắc nghiệm.
            </p>
            <button
              type="button"
              onClick={() => beginRun(last48h, 'hot')}
              disabled={!last48h.length}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-primary-500 px-4 py-3 text-sm font-bold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Dò {last48h.length} từ <ArrowRight className="h-4 w-4" />
            </button>
          </article>

          <article className="rounded-2xl border border-sky-100 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <AudioLines className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">Tổng dò 100% kho từ</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Trộn đều gõ điền từ và nghe chép chính tả trên toàn bộ kho từ.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => beginRun(vocabularies, 'all')}
                disabled={!vocabularies.length}
                className="rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Chạy liền tất cả
              </button>
              <button
                type="button"
                aria-expanded={showAllOptions}
                onClick={() => setShowAllOptions((visible) => !visible)}
                disabled={!vocabularies.length}
                className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                {showAllOptions ? 'Ẩn lựa chọn chặng' : 'Dò theo chặng 30 từ'}
              </button>
            </div>
          </article>

          <article className="flex flex-col rounded-2xl border border-sky-100 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <MessageCircle className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">Phản xạ nghĩa siêu tốc</h2>
            <p className="mt-1 flex-1 text-sm leading-6 text-slate-600">
              Nhìn từ tiếng Anh, nghe phát âm và chọn nhanh nghĩa TOEIC trong 5 giây.
            </p>
            <button
              type="button"
              onClick={startFastMeaningRun}
              disabled={!vocabularies.length}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Luyện {vocabularies.length} từ <ArrowRight className="h-4 w-4" />
            </button>
          </article>

          <article className="flex flex-col rounded-2xl border border-rose-100 bg-white p-6 shadow-sm lg:col-span-2">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
              <Flame className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">Diệt từ tử huyệt</h2>
            <p className="mt-1 flex-1 text-sm leading-6 text-slate-600">
              Ưu tiên những từ sai nhiều nhất. Trả lời đúng sẽ giảm bộ đếm sai của từ đó.
            </p>
            <button
              type="button"
              onClick={() => beginRun(topWrong, 'wrong')}
              disabled={!topWrong.length}
              className="mt-5 inline-flex items-center justify-center gap-2 self-start rounded-xl bg-rose-500 px-4 py-3 text-sm font-bold text-white hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Diệt {topWrong.length} từ <Zap className="h-4 w-4" />
            </button>
          </article>
        </section>

        {showAllOptions && (
          <section aria-label="Các chặng cấp tốc" className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">Chặng dò toàn kho</h2>
                <p className="mt-1 text-xs text-slate-500">Mỗi chặng có tối đa 30 từ. Tiến độ được giữ trong phiên làm việc này.</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{stages.length} chặng</span>
            </div>
            {stages.length ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {stages.map((stage, index) => {
                  const done = stageCompleted.includes(index);
                  return (
                    <button
                      type="button"
                      key={`stage-${index}`}
                      onClick={() => beginRun(stage, 'stage', index)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left ${done ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50 hover:border-primary-300 hover:bg-emerald-50/50'}`}
                    >
                      <span>
                        <span className="block text-sm font-bold text-slate-900">Chặng {index + 1}</span>
                        <span className="text-xs text-slate-500">{stage.length} từ</span>
                      </span>
                      {done
                        ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-label="Đã hoàn thành" />
                        : <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">Thêm từ vựng để bắt đầu chia chặng.</p>
            )}
          </section>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          Hôm nay đã nạp {todayCount} từ — cứ tiếp tục xây kho từ theo nhịp của bạn.
        </p>
      </main>
    );
  }

  if (screen === 'drill' && currentQuestion) {
    const vocab = currentQuestion.vocab;
    const total = questions.length;
    const progress = ((questionIndex + 1) / total) * 100;
    const hint = currentQuestion.letterHint ?? '';

    return (
      <main className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-3xl flex-col px-5 py-6 pb-24 md:min-h-screen md:px-8 md:py-8 md:pb-10">
        {timerEnabled && (
          <div className="mb-6">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Thời gian</span>
              <span className={`tabular-nums text-sm ${remainingMs <= timeLimitMs * 0.3 ? 'text-rose-600' : remainingMs <= timeLimitMs * 0.6 ? 'text-amber-600' : 'text-slate-700'}`}>
                {(remainingMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full ${timerColor}`}
                style={{ width: `${(remainingMs / timeLimitMs) * 100}%`, transition: 'width 40ms linear, background-color 200ms ease' }}
              />
            </div>
          </div>
        )}

        <header className="mb-6 flex items-center justify-between gap-3">
          <button type="button" onClick={() => {
            if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
            setScreen('dashboard');
          }} className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-slate-500 hover:bg-white hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" /> Rời phiên
          </button>
          <div className="text-right">
            <p className="text-sm font-bold text-slate-900">
              Câu <span className="tabular-nums">{questionIndex + 1}</span> / <span className="tabular-nums">{total}</span>
            </p>
            <p className="text-xs text-slate-500">{runMode === 'hot' ? 'Dò nóng' : runMode === 'wrong' ? 'Diệt từ tử huyệt' : runMode === 'stage' ? 'Dò theo chặng' : runMode === 'meaning' ? 'Phản xạ nghĩa' : 'Cấp tốc'}</p>
          </div>
        </header>

        <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-sky-500 transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>

        <section className="flex flex-1 flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          {currentQuestion.type === 'cloze_typing' ? (
            <>
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Gõ điền từ</span>
                {vocab.part_of_speech && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{vocab.part_of_speech}</span>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-500">Dịch nghĩa Việt → Anh</p>
              <p className="mt-2 text-2xl font-extrabold leading-relaxed text-slate-900 sm:text-3xl">
                {vocab.toeic_context_meaning || vocab.meaning_vi}
              </p>
              {vocab.toeic_context_meaning && vocab.toeic_context_meaning !== vocab.meaning_vi && (
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Nghĩa phổ biến: {vocab.meaning_vi}
                </p>
              )}
              <div className="mt-6 rounded-2xl border border-sky-100 bg-sky-50 p-5">
                <p className="mb-2 text-xs font-bold text-sky-700">Hoàn thành câu ngữ cảnh</p>
                <p className="text-base leading-7 text-slate-800">{currentQuestion.contextSentence}</p>
              </div>
              <p className="mt-5 text-sm text-slate-500">
                Gợi ý: <span className="font-mono font-bold tracking-widest text-slate-700">{hint}</span>
                <span className="ml-2">({currentQuestion.letterCount} chữ cái)</span>
              </p>
            </>
          ) : currentQuestion.type === 'audio_dictation' ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                <AudioLines className="h-8 w-8" />
              </div>
              <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700">Nghe chép chính tả</span>
              <h2 className="mt-4 text-xl font-bold text-slate-900">Nghe từ và nhập lại</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                Mặt chữ và nghĩa đang được ẩn. Nhấn <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs">Ctrl</kbd> để nghe lại.
              </p>
              <button type="button" onClick={() => void playWordAudio(vocab.word, vocab.audio_url)} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-bold text-sky-700 hover:bg-sky-100">
                <Volume2 className="h-4 w-4" /> Nghe lại
              </button>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700">Phản xạ nghĩa · Anh → Việt</span>
              <h2 className="mt-5 text-3xl font-extrabold text-slate-900">{vocab.word}</h2>
              {vocab.phonetic && <p className="mt-2 text-base text-slate-500">{vocab.phonetic}</p>}
              <button
                type="button"
                onClick={() => void playWordAudio(vocab.word, vocab.audio_url)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-bold text-sky-700 hover:bg-sky-100"
              >
                <Volume2 className="h-4 w-4" /> Nghe phát âm
              </button>
              <p className="mt-6 text-sm font-semibold text-slate-600">Chọn nghĩa tiếng Việt đúng</p>
            </div>
          )}

          {currentQuestion.type === 'fast_meaning_quiz' && !answered && (
            <div className="mt-6 grid gap-3 border-t border-slate-100 pt-6 sm:grid-cols-2">
              {currentQuestion.options.map((option, index) => (
                <button
                  type="button"
                  key={`${currentQuestion.id}-${option}`}
                  onClick={() => void submitAnswer(option)}
                  disabled={savingCount}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-4 text-left text-sm font-semibold leading-6 text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 disabled:opacity-60"
                >
                  <span className="mr-3 inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">{String.fromCharCode(65 + index)}</span>
                  {option}
                </button>
              ))}
            </div>
          )}

          {currentQuestion.type !== 'fast_meaning_quiz' && (
            <form onSubmit={handleAnswerSubmit} className="mt-8 border-t border-slate-100 pt-6">
              <label htmlFor="sprint-answer" className="mb-2 block text-sm font-bold text-slate-700">
                {currentQuestion.type === 'audio_dictation' ? 'Gõ từ bạn vừa nghe' : 'Nhập đáp án tiếng Anh'}
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  ref={answerInputRef}
                  id="sprint-answer"
                  name="answer"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  disabled={answered}
                  placeholder="Gõ đáp án rồi nhấn Enter…"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 disabled:bg-slate-50"
                />
                {!answered && (
                  <button type="submit" disabled={!answer.trim() || savingCount} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-500 px-6 py-3 text-sm font-bold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-50">
                    Kiểm tra <Keyboard className="h-4 w-4" />
                  </button>
                )}
              </div>
            </form>
          )}

          {!answered && (
            <button
              type="button"
              onClick={() => submitRef.current('', 'skip')}
              disabled={savingCount}
              className="mt-4 self-start rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
            >
              Bỏ qua / Xem đáp án ngay <span className="ml-1 text-xs text-slate-400">(Esc)</span>
            </button>
          )}

          {answered && (
            <div
              role="status"
              aria-live="polite"
              className={`mt-6 rounded-2xl border p-5 ${isCorrect ? 'border-emerald-200 bg-emerald-50/70' : 'border-rose-200 bg-rose-50/70'}`}
            >
              <div className={`mb-4 font-bold ${isCorrect ? 'text-emerald-800' : 'text-rose-800'}`}>
                {timedOut ? 'Hết giờ.' : skipped ? 'Đã bỏ qua.' : isCorrect ? 'Chính xác.' : 'Chưa đúng.'}
                {!isCorrect && <span className="ml-2">Đáp án: {vocab.word}</span>}
                {savingCount && <span className="ml-2 text-xs font-medium">Đang lưu kết quả…</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold text-slate-900">{vocab.word}</h2>
                {vocab.phonetic && <span className="text-sm text-slate-600">{vocab.phonetic}</span>}
                <button
                  type="button"
                  onClick={() => void playWordAudio(vocab.word, vocab.audio_url)}
                  aria-label={`Nghe phát âm ${vocab.word}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Volume2 className="h-4 w-4" /> Nghe
                </button>
              </div>
              <p className="mt-3 text-sm font-bold text-slate-600">Nghĩa tiếng Việt</p>
              <p className="mt-1 text-base font-semibold leading-7 text-slate-900">{vocab.meaning_vi}</p>
              {vocab.toeic_context_meaning && vocab.toeic_context_meaning !== vocab.meaning_vi && (
                <>
                  <p className="mt-3 text-sm font-bold text-slate-600">Nghĩa trong ngữ cảnh TOEIC</p>
                  <p className="mt-1 text-sm leading-6 text-slate-800">{vocab.toeic_context_meaning}</p>
                </>
              )}
              <div className="mt-4 rounded-xl border border-sky-100 bg-white/80 p-4">
                <p className="text-xs font-bold text-sky-700">Câu ngữ cảnh đầy đủ</p>
                <p className="mt-1 text-sm leading-6 text-slate-800">{getContextSentence(vocab)}</p>
              </div>
              {!isCorrect && (
                <button type="button" onClick={advanceQuestion} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-700">
                  Tiếp tục <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
          {actionError && <p role="alert" className="mt-3 text-sm text-rose-700">{actionError}</p>}
        </section>
      </main>
    );
  }

  const accuracy = questions.length ? Math.round((correctCount / questions.length) * 100) : 0;
  const averageSeconds = questions.length ? (elapsedTotalRef.current / questions.length / 1000).toFixed(1) : '0.0';

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 pb-24 md:px-8 md:pb-10">
      <header className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Lượt dò hoàn tất</h1>
          <p className="text-sm text-slate-500">{questions.length} từ đã được đưa ra trong phiên này.</p>
        </div>
      </header>

      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Độ chính xác</p>
          <p className="tabular-nums mt-1 text-3xl font-extrabold text-emerald-600">{accuracy}%</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Đúng</p>
          <p className="tabular-nums mt-1 text-3xl font-extrabold text-slate-900">{correctCount}<span className="text-base font-semibold text-slate-400"> / {questions.length}</span></p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Thời gian trung bình / câu</p>
          <p className="tabular-nums mt-1 text-3xl font-extrabold text-slate-900">{averageSeconds}<span className="ml-1 text-base font-semibold text-slate-400">giây</span></p>
        </div>
      </section>

      {actionError && <p role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{actionError}</p>}

      <section className="mb-6 rounded-2xl border border-rose-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900">Từ cần dò lại</h2>
            <p className="mt-1 text-xs text-slate-500">Lặp lại ngay các từ sai, hết giờ hoặc chưa kịp trả lời.</p>
          </div>
          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">{wrongWords.length}</span>
        </div>
        {wrongWords.length ? (
          <>
            <ul className="mb-5 divide-y divide-slate-100">
              {wrongWords.map((vocab) => (
                <li key={vocab.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{vocab.word}</p>
                    <p className="truncate text-sm text-slate-500">{vocab.meaning_vi}</p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700">Sai {(vocab.wrong_count ?? 0) + 1}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={retryWrongWords} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-5 py-3 text-sm font-bold text-white hover:bg-rose-600 sm:w-auto">
              <RotateCcw className="h-4 w-4" /> Dò lại ngay {wrongWords.length} từ vừa sai
            </button>
          </>
        ) : (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-4 text-sm font-semibold text-emerald-800">
            <Check className="h-4 w-4" /> Không có từ sai trong lượt này. Làm tốt lắm!
          </div>
        )}
      </section>

      <button type="button" onClick={() => setScreen('dashboard')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
        <ArrowLeft className="h-4 w-4" /> Về bảng cấp tốc
      </button>
    </main>
  );
}
