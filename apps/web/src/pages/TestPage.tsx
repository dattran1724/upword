import { useState, useCallback, ViewTransition } from 'react';
import { Link } from 'react-router-dom';
import {
  GraduationCap, Loader2, CheckCircle2, XCircle,
  RefreshCcw, ChevronRight, AlertTriangle, Settings2
} from 'lucide-react';
import { fetchVocabularies, resetNextReviewForWords } from '../lib/api';
import { generateComprehensiveTest, gradeTest } from '@upword/shared';
import type { VocabularyItem, QuizQuestion, QuizResult } from '@upword/shared';

type LimitOption = 'all' | 10 | 20 | 50;

function ProgressBar({ current, total }: { current: number; total: number }) {
  const pct = total > 0 ? (current / total) * 100 : 0;
  return (
    <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-slate-100">
      <div
        className="h-full bg-primary-500 transition-all duration-400"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

interface QuizQuestionCardProps {
  question: QuizQuestion;
  selected: string | null;
  onSelect: (answer: string) => void;
  submitted: boolean;
}

function QuizQuestionCard({ question, selected, onSelect, submitted }: QuizQuestionCardProps) {
  const isCorrect = (opt: string) => opt.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase();

  const optColor = (opt: string) => {
    if (!submitted) {
      return selected === opt
        ? 'border-primary-500 bg-primary-50 text-primary-800'
        : 'border-slate-200 bg-white text-slate-800 hover:border-primary-300 hover:bg-primary-50';
    }
    if (isCorrect(opt)) return 'border-emerald-400 bg-emerald-50 text-emerald-800';
    if (selected === opt && !isCorrect(opt)) return 'border-rose-400 bg-rose-50 text-rose-800';
    return 'border-slate-200 bg-white text-slate-400';
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-card p-6">
      <div className="mb-4">
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
          question.type === 'cloze'
            ? 'bg-sky-50 text-sky-700 border-sky-100'
            : 'bg-primary-50 text-primary-700 border-primary-100'
        }`}>
          {question.type === 'cloze' ? 'Điền từ' : 'Trắc nghiệm'}
        </span>
      </div>
      <p className="text-base font-semibold text-slate-900 mb-5 leading-relaxed whitespace-pre-wrap">
        {question.prompt}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {question.options.map((opt) => (
          <button
            key={opt}
            onClick={() => !submitted && onSelect(opt)}
            disabled={submitted}
            className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-all duration-150 ${optColor(opt)}`}
          >
            <div className="flex items-center gap-2">
              {submitted && isCorrect(opt) && <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />}
              {submitted && selected === opt && !isCorrect(opt) && <XCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />}
              <span>{opt}</span>
            </div>
          </button>
        ))}
      </div>
      {submitted && question.explanation && (
        <div className="mt-4 px-4 py-3 bg-slate-50 rounded-xl border border-slate-100 text-xs text-slate-600 leading-relaxed">
          <strong className="text-slate-800">Giải thích:</strong> {question.explanation}
        </div>
      )}
    </div>
  );
}

type Phase = 'config' | 'quiz' | 'result';

export default function TestPage() {
  const [phase, setPhase] = useState<Phase>('config');
  const [limit, setLimit] = useState<LimitOption>('all');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [currentQ, setCurrentQ] = useState(0);
  const [_submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resettingWords, setResettingWords] = useState(false);

  const startTest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const vocabs: VocabularyItem[] = await fetchVocabularies();
      if (vocabs.length === 0) {
        setError('Chưa có từ vựng nào trong kho. Hãy thêm từ trước!');
        return;
      }
      const qs = generateComprehensiveTest(vocabs, limit === 'all' ? undefined : limit);
      setQuestions(qs);
      setUserAnswers({});
      setCurrentQ(0);
      setSubmitted(false);
      setResult(null);
      setPhase('quiz');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  const handleSelect = (answer: string) => {
    const q = questions[currentQ];
    if (!q) return;
    setUserAnswers((prev) => ({ ...prev, [q.id]: answer }));
  };

  const goNext = () => {
    if (currentQ < questions.length - 1) {
      setCurrentQ((i) => i + 1);
    }
  };

  const submitTest = () => {
    const gradedResult = gradeTest(questions, userAnswers);
    setResult(gradedResult);
    setSubmitted(true);
    setPhase('result');
  };

  const handleResetWrongWords = async () => {
    if (!result) return;
    setResettingWords(true);
    try {
      await resetNextReviewForWords(result.incorrectWordIds);
    } finally {
      setResettingWords(false);
    }
  };

  const restart = () => {
    setPhase('config');
    setQuestions([]);
    setUserAnswers({});
    setResult(null);
    setSubmitted(false);
    setCurrentQ(0);
  };

  /* ---- Config phase ---- */
  if (phase === 'config') {
    return (
      <ViewTransition enter="slide-up" exit="fade-out" default="none">
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center mx-auto mb-4">
              <GraduationCap className="w-7 h-7 text-primary-600" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mb-2">Phòng kiểm tra</h1>
            <p className="text-sm text-slate-500">Kiểm tra toàn bộ từ vựng bạn đã lưu với đa dạng dạng câu hỏi.</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-card p-6 mb-5">
            <div className="flex items-center gap-2 mb-4">
              <Settings2 className="w-4 h-4 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700">Số lượng câu hỏi</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(['all', 10, 20, 50] as LimitOption[]).map((opt) => (
                <button
                  key={String(opt)}
                  onClick={() => setLimit(opt)}
                  className={`flex-1 min-w-[60px] py-2.5 rounded-xl text-sm font-semibold border transition ${
                    limit === opt
                      ? 'bg-primary-500 text-white border-primary-500 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-primary-300'
                  }`}
                >
                  {opt === 'all' ? 'Tất cả' : `${opt} câu`}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-100 text-sm text-rose-700 mb-4">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" /> {error}
            </div>
          )}

          <button
            onClick={startTest}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
            {loading ? 'Đang tạo đề thi…' : 'Bắt đầu kiểm tra'}
          </button>
        </div>
      </div>
      </ViewTransition>
    );
  }

  /* ---- Quiz phase ---- */
  if (phase === 'quiz' && questions.length > 0) {
    const q = questions[currentQ];
    const answered = !!userAnswers[q.id];
    const allAnswered = questions.every((qx) => !!userAnswers[qx.id]);

    return (
      <ViewTransition enter="fade-in" exit="fade-out" default="none">
      <div className="min-h-screen flex flex-col p-6 lg:p-8">
        <ProgressBar current={currentQ + 1} total={questions.length} />

        <div className="max-w-2xl mx-auto w-full pt-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <span className="text-sm font-semibold text-slate-500 tabular">
              Câu {currentQ + 1} / {questions.length}
            </span>
            {allAnswered && (
              <button
                onClick={submitTest}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition"
              >
                Nộp bài
              </button>
            )}
          </div>

          <QuizQuestionCard
            question={q}
            selected={userAnswers[q.id] ?? null}
            onSelect={handleSelect}
            submitted={false}
          />

          {/* Navigation */}
          <div className="flex items-center justify-between mt-6">
            <button
              onClick={() => setCurrentQ((i) => Math.max(0, i - 1))}
              disabled={currentQ === 0}
              className="flex items-center gap-1 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition"
            >
              <ChevronRight className="w-4 h-4 rotate-180" /> Trước
            </button>

            {currentQ < questions.length - 1 ? (
              <button
                onClick={goNext}
                disabled={!answered}
                className="flex items-center gap-1 px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold disabled:opacity-50 transition"
              >
                Tiếp theo <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={submitTest}
                disabled={!allAnswered}
                className="flex items-center gap-1 px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold disabled:opacity-50 transition"
              >
                Nộp bài <CheckCircle2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Question dots */}
          <div className="flex flex-wrap gap-1.5 mt-6 justify-center">
            {questions.map((qx, i) => (
              <button
                key={qx.id}
                onClick={() => setCurrentQ(i)}
                className={`w-7 h-7 rounded-lg text-xs font-semibold transition ${
                  i === currentQ
                    ? 'bg-primary-500 text-white'
                    : userAnswers[qx.id]
                    ? 'bg-primary-100 text-primary-700'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      </div>
      </ViewTransition>
    );
  }

  /* ---- Result phase ---- */
  if (phase === 'result' && result) {
    const pct = result.percentage;
    const scoreColor = pct >= 80 ? 'text-primary-600' : pct >= 50 ? 'text-amber-600' : 'text-rose-600';

    return (
      <ViewTransition enter="slide-up" exit="fade-out" default="none">
      <div className="min-h-screen p-6 lg:p-8">
        <div className="max-w-2xl mx-auto">
          {/* Score header */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-card p-8 text-center mb-6">
            <div className={`text-5xl font-extrabold tabular mb-2 ${scoreColor}`}>{pct}%</div>
            <div className="text-slate-600 text-sm mb-1">
              Đúng {result.score} / {result.totalQuestions} câu
            </div>
            <div className="text-slate-400 text-xs">
              {pct >= 80 ? 'Xuất sắc! Bạn đang nắm vững từ vựng.' : pct >= 50 ? 'Khá tốt! Tiếp tục ôn luyện nhé.' : 'Hãy ôn lại những từ chưa thuộc.'}
            </div>

            {result.incorrectWordIds.length > 0 && (
              <button
                onClick={handleResetWrongWords}
                disabled={resettingWords}
                className="mt-5 flex items-center gap-2 mx-auto px-5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold hover:bg-amber-100 transition disabled:opacity-60"
              >
                {resettingWords ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCcw className="w-4 h-4" />}
                Đưa {result.incorrectWordIds.length} từ sai vào ôn tập hôm nay
              </button>
            )}
          </div>

          {/* Detail list */}
          <div className="space-y-3 mb-6">
            {result.details.map((detail, i) => {
              const q = questions[i];
              return (
                <div
                  key={detail.questionId}
                  className={`bg-white rounded-2xl border shadow-card p-5 ${
                    detail.isCorrect ? 'border-emerald-100' : 'border-rose-100'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {detail.isCorrect
                      ? <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" />
                      : <XCircle className="w-5 h-5 text-rose-500 flex-shrink-0 mt-0.5" />
                    }
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-400 mb-1">Câu {i + 1} · {q?.type === 'cloze' ? 'Điền từ' : 'Trắc nghiệm'}</div>
                      <p className="text-sm text-slate-900 font-medium mb-2 line-clamp-2">{q?.prompt}</p>
                      {!detail.isCorrect && (
                        <div className="flex flex-wrap gap-2 text-xs mt-1">
                          <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-100">
                            Bạn chọn: {detail.userAnswer || '(bỏ trống)'}
                          </span>
                          <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100">
                            Đúng: {detail.correctAnswer}
                          </span>
                        </div>
                      )}
                      {detail.explanation && (
                        <p className="text-xs text-slate-500 mt-2 leading-relaxed">{detail.explanation}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Actions */}
          <div className="flex gap-3 justify-center">
            <button onClick={restart} className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">
              <RefreshCcw className="w-4 h-4" /> Làm lại
            </button>
            <Link to="/review" className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition">
              Ôn tập ngay <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
      </ViewTransition>
    );
  }

  return null;
}
