import { useState, useEffect, useCallback, startTransition, ViewTransition } from 'react';

import {
  Search, Plus, Volume2, ChevronRight, Loader2,
  Sparkles, BookmarkCheck, Clock3, Layers,
  ExternalLink, Trash2, X
} from 'lucide-react';
import {
  fetchVocabularies,
  findVocabularyByWord,
  enrichVocab,
  upsertVocabulary,
  refreshExistingVocabulary,
  deleteVocabulary,
} from '../lib/api';
import type { UpsertVocabularyResult } from '../lib/api';
import { playWordAudio } from '@upword/shared';
import type { VocabularyItem } from '@upword/shared';
import { Modal } from '../components/Modal';
import { PosBadge } from '../components/Badge';

type FilterType = 'all' | 'due' | 'learned';

function StatCard({ value, label, color }: { value: number | string; label: string; color: string }) {
  return (
    <div className={`bg-white rounded-2xl p-5 border border-slate-100 shadow-card`}>
      <div className={`text-3xl font-extrabold tabular ${color}`}>{value}</div>
      <div className="text-xs text-slate-500 mt-1 font-medium">{label}</div>
    </div>
  );
}

function HighlightWord({ sentence, word }: { sentence: string; word: string }) {
  if (!sentence || !word) return <span>{sentence}</span>;
  const regex = new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  const parts = sentence.split(regex);
  return (
    <span>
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

function AddWordModal({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (result: UpsertVocabularyResult) => void;
}) {
  const [word, setWord] = useState('');
  const [context, setContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const existing = await findVocabularyByWord(word.trim());
      if (existing) {
        const result = await refreshExistingVocabulary(word.trim(), context.trim() || undefined);
        onAdded(result);
        onClose();
        return;
      }

      let enriched: Record<string, unknown>;
      try {
        enriched = await enrichVocab({
          word: word.trim(),
          context_sentence: context.trim() || undefined,
        });
      } catch (enrichError) {
        throw new Error(
          enrichError instanceof Error
            ? `Không thể phân tích từ: ${enrichError.message}`
            : 'Không thể phân tích từ. Vui lòng thử lại.'
        );
      }

      const now = new Date().toISOString();
      const result = await upsertVocabulary({
        word: (enriched.word as string) || word.trim(),
        phonetic: (enriched.phonetic as string) ?? null,
        audio_url: (enriched.audio_url as string) ?? null,
        part_of_speech: (enriched.part_of_speech as string) ?? null,
        meaning_vi: (enriched.meaning_vi as string) || '',
        meanings_vi: (enriched.meanings_vi as string[]) ?? [(enriched.meaning_vi as string) || ''],
        toeic_context_meaning: (enriched.toeic_context_meaning as string) ?? null,
        context_sentence: (enriched.context_sentence as string) || context.trim() || null,
        source_url: null,
        word_family: (enriched.word_family as VocabularyItem['word_family']) ?? [],
        collocations: (enriched.collocations as string[]) ?? [],
        synonyms: (enriched.synonyms as string[]) ?? [],
        repetitions: 0,
        interval: 0,
        ease_factor: 2.5,
        next_review_at: now,
      });
      onAdded(result);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Từ vựng *</label>
        <input
          value={word}
          onChange={(e) => setWord(e.target.value)}
          required
          placeholder="e.g. allocate"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Câu ví dụ (tùy chọn)</label>
        <textarea
          value={context}
          onChange={(e) => setContext(e.target.value)}
          rows={3}
          placeholder="Dán câu chứa từ vựng để AI phân tích ngữ cảnh TOEIC chính xác hơn..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
      </div>
      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-100 text-sm text-rose-700">{error}</div>
      )}
      {loading && (
        <div className="flex items-center gap-2 text-sm text-primary-600">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Đang phân tích với Gemini AI…</span>
        </div>
      )}
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Hủy</button>
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {loading ? 'Đang xử lý…' : 'Thêm từ'}
        </button>
      </div>
    </form>
  );
}

function VocabDetailModal({ vocab, onClose, onDelete }: { vocab: VocabularyItem; onClose: () => void; onDelete: (id: string) => void }) {
  const isDue = new Date(vocab.next_review_at) <= new Date();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-2xl font-bold text-slate-900">{vocab.word}</h3>
            <PosBadge pos={vocab.part_of_speech} />
            {isDue && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100">Đến hạn ôn</span>}
          </div>
          {vocab.phonetic && <div className="text-sm text-slate-500 mt-1 font-mono">{vocab.phonetic}</div>}
        </div>
        <button
          onClick={() => { void playWordAudio(vocab.word, vocab.audio_url); }}
          className="flex-shrink-0 p-2 rounded-xl bg-sky-50 text-sky-600 hover:bg-sky-100 transition"
          title="Phát âm"
        >
          <Volume2 className="w-4 h-4" />
        </button>
      </div>

      {/* Meaning */}
      <div className="bg-primary-50 rounded-xl p-4">
        <div className="text-xs font-semibold text-primary-600 uppercase tracking-wider mb-1">Các nghĩa tiếng Việt</div>
        {vocab.meanings_vi?.length ? (
          <ol className="list-decimal space-y-1 pl-5 text-sm font-medium text-slate-900 marker:text-primary-600">
            {vocab.meanings_vi.map((meaning, index) => <li key={`${index}-${meaning}`}>{meaning}</li>)}
          </ol>
        ) : (
          <div className="text-sm font-semibold text-slate-900">{vocab.meaning_vi}</div>
        )}
      </div>

      {/* TOEIC context meaning */}
      {vocab.toeic_context_meaning && (
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Ngữ cảnh TOEIC</div>
          <p className="text-sm text-slate-700 leading-relaxed">{vocab.toeic_context_meaning}</p>
        </div>
      )}

      {/* Context sentence */}
      {vocab.context_sentence && (
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Câu ngữ cảnh</div>
          <p className="text-sm text-slate-700 leading-relaxed italic bg-slate-50 rounded-xl p-3 border border-slate-100">
            <HighlightWord sentence={vocab.context_sentence} word={vocab.word} />
          </p>
          {vocab.source_url && (
            <a href={vocab.source_url} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs text-sky-600 hover:underline">
              <ExternalLink className="w-3 h-3" /> Xem nguồn
            </a>
          )}
        </div>
      )}

      {/* Word family */}
      {vocab.word_family && vocab.word_family.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Từ cùng họ</div>
          <div className="flex flex-wrap gap-2">
            {vocab.word_family.map((wf) => (
              <span key={wf.word} className="inline-flex flex-col px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <span className="font-semibold text-slate-900">{wf.word}</span>
                <span className="text-slate-500">{wf.pos} · {wf.meaning}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Collocations */}
      {vocab.collocations && vocab.collocations.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Cụm từ thường gặp</div>
          <div className="flex flex-wrap gap-1.5">
            {vocab.collocations.map((c) => (
              <span key={c} className="px-2.5 py-1 rounded-xl bg-sky-50 text-sky-700 text-xs font-medium border border-sky-100">{c}</span>
            ))}
          </div>
        </div>
      )}

      {/* Synonyms */}
      {vocab.synonyms && vocab.synonyms.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Từ đồng nghĩa</div>
          <div className="flex flex-wrap gap-1.5">
            {vocab.synonyms.map((s) => (
              <span key={s} className="px-2.5 py-1 rounded-xl bg-primary-50 text-primary-700 text-xs font-medium border border-primary-100">{s}</span>
            ))}
          </div>
        </div>
      )}

      {/* SRS state */}
      <div className="flex gap-3 text-xs text-slate-400 pt-2 border-t border-slate-100">
        <span>Lặp lại: <strong className="text-slate-600">{vocab.repetitions}×</strong></span>
        <span>Khoảng cách: <strong className="text-slate-600">{vocab.interval} ngày</strong></span>
        <span>EF: <strong className="text-slate-600">{vocab.ease_factor.toFixed(2)}</strong></span>
      </div>

      {/* Delete */}
      <div className="flex justify-end pt-1">
        <button
          onClick={() => { onDelete(vocab.id); onClose(); }}
          className="flex items-center gap-1.5 text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-50 px-3 py-1.5 rounded-lg transition"
        >
          <Trash2 className="w-3.5 h-3.5" /> Xóa từ này
        </button>
      </div>
    </div>
  );
}

function VocabCard({ vocab, onDetail, onPlay }: {
  vocab: VocabularyItem;
  onDetail: (v: VocabularyItem) => void;
  onPlay: (v: VocabularyItem) => void;
}) {
  const isDue = new Date(vocab.next_review_at) <= new Date();
  const isLearned = vocab.repetitions >= 3;

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-card hover:shadow-card-hover transition-all duration-200 p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-slate-900 text-base truncate">{vocab.word}</span>
            <PosBadge pos={vocab.part_of_speech} />
          </div>
          {vocab.phonetic && <div className="text-xs text-slate-400 font-mono mt-0.5">{vocab.phonetic}</div>}
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onPlay(vocab); }}
          className="flex-shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-sky-50 transition"
          title="Phát âm"
          aria-label={`Phát âm từ ${vocab.word}`}
        >
          <Volume2 className="w-4 h-4" />
        </button>
      </div>

      <p className="text-sm text-slate-700 font-medium leading-snug line-clamp-2">{vocab.meaning_vi}</p>

      {vocab.context_sentence && (
        <p className="text-xs text-slate-500 leading-relaxed italic line-clamp-2">
          "{vocab.context_sentence}"
        </p>
      )}

      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-1.5">
          {isDue && !isLearned && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100">
              <Clock3 className="w-3 h-3" /> Đến hạn
            </span>
          )}
          {isLearned && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-100">
              <BookmarkCheck className="w-3 h-3" /> Đã thuộc
            </span>
          )}
        </div>
        <button
          onClick={() => onDetail(vocab)}
          className="flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-primary-600 transition"
        >
          Chi tiết <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function VocabPage() {
  const [vocabs, setVocabs] = useState<VocabularyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [detailVocab, setDetailVocab] = useState<VocabularyItem | null>(null);
  const [saveNotice, setSaveNotice] = useState<{ word: string; duplicate: boolean } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchVocabularies();
      startTransition(() => setVocabs(data));
    } catch {
      /* noop */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!saveNotice) return;
    const timeoutId = window.setTimeout(() => setSaveNotice(null), 6000);
    return () => window.clearTimeout(timeoutId);
  }, [saveNotice]);

  const handleVocabularySaved = ({ vocabulary, duplicate }: UpsertVocabularyResult) => {
    setVocabs((previous) => [
      vocabulary,
      ...previous.filter((item) => item.id !== vocabulary.id),
    ]);
    setSaveNotice({ word: vocabulary.word, duplicate });
  };

  const handlePlay = (v: VocabularyItem) => void playWordAudio(v.word, v.audio_url);

  const handleDelete = async (id: string) => {
    try {
      await deleteVocabulary(id);
      setVocabs((prev) => prev.filter((v) => v.id !== id));
    } catch { /* noop */ }
  };

  const now = new Date();
  const dueCount = vocabs.filter((v) => new Date(v.next_review_at) <= now).length;
  const learnedCount = vocabs.filter((v) => v.repetitions >= 3).length;
  const retentionRate = vocabs.length > 0 ? Math.round((learnedCount / vocabs.length) * 100) : 0;

  const filtered = vocabs.filter((v) => {
    const matchSearch = !search || v.word.toLowerCase().includes(search.toLowerCase()) || v.meaning_vi.toLowerCase().includes(search.toLowerCase());
    if (!matchSearch) return false;
    if (filter === 'due') return new Date(v.next_review_at) <= now;
    if (filter === 'learned') return v.repetitions >= 3;
    return true;
  });

  return (
    <ViewTransition enter="slide-up" exit="fade-out" default="none">
    <div className="p-6 lg:p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Kho từ vựng</h1>
          <p className="text-sm text-slate-500 mt-0.5">Toàn bộ từ vựng TOEIC bạn đã lưu</p>
        </div>
        <button
          onClick={() => setAddOpen(true)}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition shadow-sm"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
          Thêm từ nhanh
        </button>
      </div>

      {saveNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
            saveNotice.duplicate
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {saveNotice.duplicate
            ? `Từ ${saveNotice.word} đã có trong kho — Đã cập nhật ngữ cảnh mới & đẩy vào mục Từ tử huyệt để ôn lại!`
            : `Đã lưu từ ${saveNotice.word} vào kho.`}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <StatCard value={vocabs.length} label="Từ đã lưu" color="text-slate-900" />
        <StatCard value={dueCount} label="Đến hạn ôn hôm nay" color="text-amber-600" />
        <StatCard value={`${retentionRate}%`} label="Tỷ lệ ghi nhớ" color="text-primary-600" />
      </div>

      {/* Search + Filter */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm từ vựng…"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 bg-white rounded-xl border border-slate-200 p-1">
          {(['all', 'due', 'learned'] as FilterType[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filter === f ? 'bg-primary-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              {f === 'all' ? 'Tất cả' : f === 'due' ? 'Đến hạn' : 'Đã thuộc'}
            </button>
          ))}
        </div>
      </div>

      {/* Vocab grid */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-center">
          <Layers className="w-10 h-10 text-slate-200 mb-3" />
          <p className="text-slate-500 font-medium">
            {search ? 'Không tìm thấy từ nào phù hợp.' : 'Chưa có từ vựng nào. Hãy thêm từ đầu tiên!'}
          </p>
          {!search && (
            <button onClick={() => setAddOpen(true)} className="mt-4 px-4 py-2 rounded-xl bg-primary-50 text-primary-700 text-sm font-semibold hover:bg-primary-100 transition">
              Thêm từ ngay
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((v) => (
            <ViewTransition key={v.id} enter="slide-up" default="none">
              <VocabCard vocab={v} onDetail={setDetailVocab} onPlay={handlePlay} />
            </ViewTransition>
          ))}
        </div>
      )}

      {/* Add word modal */}
      <Modal isOpen={addOpen} onClose={() => setAddOpen(false)} title="Thêm từ vựng mới" size="md">
        <AddWordModal onClose={() => setAddOpen(false)} onAdded={handleVocabularySaved} />
      </Modal>

      {/* Detail modal */}
      <Modal isOpen={!!detailVocab} onClose={() => setDetailVocab(null)} title="Chi tiết từ vựng" size="lg">
        {detailVocab && (
          <VocabDetailModal vocab={detailVocab} onClose={() => setDetailVocab(null)} onDelete={handleDelete} />
        )}
      </Modal>
    </div>
    </ViewTransition>
  );
}
