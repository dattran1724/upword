import {
  VocabularyItem,
  QuizQuestion,
  QuizResult,
  QuestionResultDetail,
  SprintQuestion,
  SprintQuestionType,
} from './types';

// Fallback plausible TOEIC workplace meanings when vocabList has few items
const TOEIC_FALLBACK_MEANINGS = [
  'triển khai kế hoạch hoặc quy trình công việc mới',
  'đàm phán điều khoản hợp đồng thương mại',
  'phân bổ ngân sách cho quý tiếp theo',
  'đánh giá hiệu suất làm việc định kỳ',
  'hoãn lại cuộc họp hội đồng quản trị',
  'đệ trình đề xuất kinh doanh lên cấp trên',
  'tối ưu hóa quy trình vận hành chuỗi cung ứng',
  'tuân thủ các quy định an toàn lao động',
];

// Fallback TOEIC vocabulary words
const TOEIC_FALLBACK_WORDS = [
  'implement',
  'negotiate',
  'allocate',
  'evaluate',
  'postpone',
  'submit',
  'optimize',
  'comply',
];

/**
 * Fisher-Yates array shuffle (non-mutating)
 */
function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function getToeicMeaning(vocab: VocabularyItem): string {
  return vocab.toeic_context_meaning?.trim() || vocab.meaning_vi.trim();
}

function getSprintLetterHint(word: string): string {
  return Array.from(word)
    .map((letter, index) => (
      /\s/.test(letter) ? '' : index === 0 ? letter.toLowerCase() : '_'
    ))
    .filter(Boolean)
    .join(' ');
}

function maskSprintContext(sentence: string, word: string): string {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const expression = new RegExp(`\\b${escaped}\\b`, 'i');
  if (expression.test(sentence)) return sentence.replace(expression, '______');

  const index = sentence.toLowerCase().indexOf(word.toLowerCase());
  if (index >= 0) {
    return `${sentence.slice(0, index)}______${sentence.slice(index + word.length)}`;
  }
  return `${sentence} (______ )`;
}

/**
 * Builds sprint drills for spelling, listening, meaning recognition, or a 50/50 mix.
 */
export function generateSprintQuestions(
  vocabList: VocabularyItem[],
  mode: SprintQuestionType | 'mixed',
): SprintQuestion[] {
  if (!vocabList.length) return [];

  return vocabList.map((vocab, index) => {
    const type: SprintQuestionType = mode === 'mixed'
      ? index % 2 === 0 ? 'cloze_typing' : 'audio_dictation'
      : mode;
    const fullContext = vocab.context_sentence?.trim()
      || `The team discussed ${vocab.word} during the business meeting.`;
    const correctAnswer = type === 'fast_meaning_quiz'
      ? getToeicMeaning(vocab)
      : vocab.word;
    const sharedQuestionFields = {
      meaningVi: vocab.meaning_vi,
      toeicContextMeaning: vocab.toeic_context_meaning,
      partOfSpeech: vocab.part_of_speech,
      contextSentence: type === 'cloze_typing'
        ? maskSprintContext(fullContext, vocab.word)
        : fullContext,
      phonetic: vocab.phonetic,
      audioUrl: vocab.audio_url,
    };

    if (type !== 'fast_meaning_quiz') {
      return {
        id: `sprint-${type}-${vocab.id}-${index}`,
        type,
        vocab,
        options: [],
        correctAnswer,
        ...sharedQuestionFields,
        ...(type === 'cloze_typing' && {
          letterHint: getSprintLetterHint(vocab.word),
          letterCount: Array.from(vocab.word.replace(/\s/g, '')).length,
        }),
      };
    }

    const otherMeanings = vocabList
      .filter((item) => item.id !== vocab.id)
      .map(getToeicMeaning)
      .filter((meaning) => meaning && meaning.toLowerCase() !== correctAnswer.toLowerCase());
    const distractors: string[] = [];
    for (const meaning of otherMeanings) {
      if (!distractors.some((item) => item.toLowerCase() === meaning.toLowerCase())) {
        distractors.push(meaning);
      }
    }
    const fallbackMeanings = TOEIC_FALLBACK_MEANINGS.filter(
      (meaning) => meaning.toLowerCase() !== correctAnswer.toLowerCase(),
    );
    for (const meaning of shuffleArray(fallbackMeanings)) {
      if (distractors.length >= 3) break;
      if (!distractors.some((item) => item.toLowerCase() === meaning.toLowerCase())) {
        distractors.push(meaning);
      }
    }

    return {
      id: `sprint-${type}-${vocab.id}-${index}`,
      type,
      vocab,
      options: shuffleArray([correctAnswer, ...shuffleArray(distractors).slice(0, 3)]),
      correctAnswer,
      ...sharedQuestionFields,
    };
  });
}

/**
 * Generates cloze sentence by replacing target word with ______
 */
function maskWordInSentence(sentence: string, word: string): string {
  if (!sentence || !word) return sentence || '';

  // Escape regex special chars
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}\\b`, 'i');

  if (regex.test(sentence)) {
    return sentence.replace(regex, '______');
  }

  // Fallback if word boundary fails due to symbols
  const lowerSentence = sentence.toLowerCase();
  const lowerWord = word.toLowerCase();
  const idx = lowerSentence.indexOf(lowerWord);
  if (idx !== -1) {
    return (
      sentence.slice(0, idx) +
      '______' +
      sentence.slice(idx + word.length)
    );
  }

  return `${sentence} (Từ cần điền: ______)`;
}

/**
 * Tạo bài kiểm tra từ toàn bộ danh sách từ vựng người dùng đã lưu.
 * Nếu không truyền `limit` thì lấy tất cả các từ trong vocabList.
 * Sinh đa dạng 2 dạng câu hỏi:
 * (a) Trắc nghiệm 4 đáp án nghĩa công sở TOEIC
 * (b) Điền từ vào chỗ trống (Cloze test) dựa trên context_sentence
 *
 * @param vocabList Danh sách từ vựng của người dùng
 * @param limit Số lượng câu hỏi tối đa muốn tạo (tuỳ chọn)
 */
export function generateComprehensiveTest(
  vocabList: VocabularyItem[],
  limit?: number
): QuizQuestion[] {
  if (!vocabList || vocabList.length === 0) {
    return [];
  }

  // Shuffle vocabulary list to randomize selection
  const shuffledVocab = shuffleArray(vocabList);
  const selectedVocab =
    typeof limit === 'number' && limit > 0
      ? shuffledVocab.slice(0, limit)
      : shuffledVocab;

  const questions: QuizQuestion[] = [];

  selectedVocab.forEach((item, index) => {
    // Alternate question types: even index -> cloze if context_sentence exists, odd -> multiple choice
    const canDoCloze = Boolean(
      item.context_sentence &&
      item.context_sentence.toLowerCase().includes(item.word.toLowerCase())
    );

    const questionType = index % 2 === 0 && canDoCloze ? 'cloze' : 'multiple_choice';

    if (questionType === 'cloze' && item.context_sentence) {
      // 1. Cloze Test Question
      const clozeSentence = maskWordInSentence(item.context_sentence, item.word);
      const correctAnswer = item.word;

      // Pick 3 distractors (other words from vocabList or fallback)
      const otherWords = vocabList
        .filter((v) => v.id !== item.id && v.word.toLowerCase() !== item.word.toLowerCase())
        .map((v) => v.word);

      const combinedWordPool = Array.from(new Set([...otherWords, ...TOEIC_FALLBACK_WORDS]))
        .filter((w) => w.toLowerCase() !== item.word.toLowerCase());

      const distractors = shuffleArray(combinedWordPool).slice(0, 3);
      const options = shuffleArray([correctAnswer, ...distractors]);

      questions.push({
        id: `quiz-cloze-${item.id}-${index}`,
        type: 'cloze',
        wordId: item.id,
        targetWord: item.word,
        prompt: `Chọn từ thích hợp điền vào chỗ trống:\n"${clozeSentence}"`,
        options,
        correctAnswer,
        contextSentence: item.context_sentence,
        explanation: `Từ đúng là "${item.word}" (${item.part_of_speech || ''}): ${item.meaning_vi}.`,
      });
    } else {
      // 2. Multiple Choice Question (TOEIC Meaning)
      const correctAnswer = item.toeic_context_meaning || item.meaning_vi;

      const otherMeanings = vocabList
        .filter((v) => v.id !== item.id)
        .map((v) => v.toeic_context_meaning || v.meaning_vi)
        .filter((m) => m && m.toLowerCase() !== correctAnswer.toLowerCase());

      const combinedMeaningPool = Array.from(
        new Set([...otherMeanings, ...TOEIC_FALLBACK_MEANINGS])
      ).filter((m) => m.toLowerCase() !== correctAnswer.toLowerCase());

      const distractors = shuffleArray(combinedMeaningPool).slice(0, 3);
      const options = shuffleArray([correctAnswer, ...distractors]);

      questions.push({
        id: `quiz-mc-${item.id}-${index}`,
        type: 'multiple_choice',
        wordId: item.id,
        targetWord: item.word,
        prompt: `Từ "${item.word}" ${item.phonetic ? `(${item.phonetic})` : ''} có nghĩa là gì trong ngữ cảnh công sở TOEIC?`,
        options,
        correctAnswer,
        contextSentence: item.context_sentence,
        explanation: `"${item.word}" có nghĩa là: ${correctAnswer}.${item.context_sentence ? ` Ví dụ: "${item.context_sentence}"` : ''}`,
      });
    }
  });

  return questions;
}

/**
 * Chấm điểm bài kiểm tra, trả về điểm số, %, danh sách chi tiết và ID các từ làm sai.
 *
 * @param questions Danh sách câu hỏi trong bài kiểm tra
 * @param userAnswers Đáp án của người dùng theo dạng { [questionId]: answer }
 */
export function gradeTest(
  questions: QuizQuestion[],
  userAnswers: Record<string, string>
): QuizResult {
  if (!questions || questions.length === 0) {
    return {
      score: 0,
      totalQuestions: 0,
      percentage: 0,
      details: [],
      incorrectWordIds: [],
    };
  }

  let score = 0;
  const details: QuestionResultDetail[] = [];
  const incorrectWordIdsSet = new Set<string>();

  for (const q of questions) {
    const rawAnswer = userAnswers[q.id] || '';
    const userAnswer = rawAnswer.trim();
    const isCorrect =
      userAnswer.toLowerCase() === q.correctAnswer.trim().toLowerCase();

    if (isCorrect) {
      score += 1;
    } else {
      incorrectWordIdsSet.add(q.wordId);
    }

    details.push({
      questionId: q.id,
      wordId: q.wordId,
      userAnswer,
      correctAnswer: q.correctAnswer,
      isCorrect,
      explanation: q.explanation,
    });
  }

  const totalQuestions = questions.length;
  const percentage = Math.round((score / totalQuestions) * 1000) / 10;

  return {
    score,
    totalQuestions,
    percentage,
    details,
    incorrectWordIds: Array.from(incorrectWordIdsSet),
  };
}
