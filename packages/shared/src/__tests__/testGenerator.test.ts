import { describe, it, expect } from 'vitest';
import { generateComprehensiveTest, generateSprintQuestions, gradeTest } from '../testGenerator';
import { VocabularyItem, QuizQuestion } from '../types';

const mockVocabList: VocabularyItem[] = [
  {
    id: 'vocab-1',
    user_id: 'user-123',
    word: 'implement',
    phonetic: '/ˈɪmplɪment/',
    meaning_vi: 'thực thi, triển khai',
    toeic_context_meaning: 'triển khai kế hoạch hoặc quy trình công việc mới',
    context_sentence: 'The team will implement the new software next Monday.',
    repetitions: 2,
    interval: 6,
    ease_factor: 2.5,
    next_review_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  },
  {
    id: 'vocab-2',
    user_id: 'user-123',
    word: 'negotiate',
    phonetic: '/nəˈɡoʊʃieɪt/',
    meaning_vi: 'đàm phán, thương lượng',
    toeic_context_meaning: 'thương thảo điều khoản hợp đồng với đối tác',
    context_sentence: 'We need to negotiate better payment terms with the supplier.',
    repetitions: 1,
    interval: 1,
    ease_factor: 2.5,
    next_review_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  },
  {
    id: 'vocab-3',
    user_id: 'user-123',
    word: 'allocate',
    phonetic: '/ˈæləkeɪt/',
    meaning_vi: 'phân bổ',
    toeic_context_meaning: 'phân bổ ngân sách và nhân lực cho dự án',
    context_sentence: 'The director will allocate sufficient resources to the department.',
    repetitions: 0,
    interval: 0,
    ease_factor: 2.5,
    next_review_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  },
  {
    id: 'vocab-4',
    user_id: 'user-123',
    word: 'comply',
    phonetic: '/kəmˈplaɪ/',
    meaning_vi: 'tuân thủ',
    toeic_context_meaning: 'tuân theo các quy định và tiêu chuẩn pháp lý',
    context_sentence: 'All employees must comply with the code of conduct.',
    repetitions: 3,
    interval: 15,
    ease_factor: 2.6,
    next_review_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  },
];

describe('Test Generator (generateComprehensiveTest & gradeTest)', () => {
  describe('generateSprintQuestions', () => {
    it('creates a cloze typing question for each item with the full vocabulary record', () => {
      const questions = generateSprintQuestions(mockVocabList, 'cloze_typing');

      expect(questions).toHaveLength(mockVocabList.length);
      expect(questions.every((question) => question.type === 'cloze_typing')).toBe(true);
      expect(questions[0].vocab.meaning_vi).toBe(mockVocabList[0].meaning_vi);
      expect(questions[0].vocab.context_sentence).toBe(mockVocabList[0].context_sentence);
      expect(questions[0].meaningVi).toBe(mockVocabList[0].meaning_vi);
      expect(questions[0].toeicContextMeaning).toBe(mockVocabList[0].toeic_context_meaning);
      expect(questions[0].contextSentence).toContain('______');
      expect(questions[0].contextSentence).not.toContain('implement');
      expect(questions[0].letterHint).toBe('i _ _ _ _ _ _ _ _');
      expect(questions[0].letterCount).toBe(9);
      expect(questions[0].correctAnswer).toBe(mockVocabList[0].word);
    });

    it('creates mixed 50/50 spelling and dictation questions', () => {
      const vocabWithAudio = mockVocabList.map((vocab, index) => (
        index === 0 ? { ...vocab, audio_url: 'https://example.com/audio.mp3' } : vocab
      ));
      const questions = generateSprintQuestions(vocabWithAudio, 'mixed');

      expect(questions.filter((question) => question.type === 'cloze_typing')).toHaveLength(2);
      expect(questions.filter((question) => question.type === 'audio_dictation')).toHaveLength(2);
      expect(questions.some((question) => question.vocab.audio_url)).toBe(true);
    });

    it('creates four distinct TOEIC meaning choices including the correct meaning', () => {
      const questions = generateSprintQuestions(mockVocabList, 'fast_meaning_quiz');

      expect(questions.every((question) => question.type === 'fast_meaning_quiz')).toBe(true);
      for (const question of questions) {
        expect(question.options).toHaveLength(4);
        expect(new Set(question.options).size).toBe(4);
        expect(question.options).toContain(question.correctAnswer);
        expect(question.correctAnswer).toBe(
          question.vocab.toeic_context_meaning || question.vocab.meaning_vi,
        );
      }
    });
  });

  describe('generateComprehensiveTest', () => {
    it('returns empty array when vocabList is empty', () => {
      const questions = generateComprehensiveTest([]);
      expect(questions).toEqual([]);
    });

    it('generates questions for all items when limit is not specified', () => {
      const questions = generateComprehensiveTest(mockVocabList);
      expect(questions.length).toBe(mockVocabList.length);
    });

    it('respects limit parameter when specified', () => {
      const questions = generateComprehensiveTest(mockVocabList, 2);
      expect(questions.length).toBe(2);
    });

    it('creates diverse question types: multiple_choice and cloze', () => {
      const questions = generateComprehensiveTest(mockVocabList);
      const types = new Set(questions.map((q) => q.type));
      expect(types.has('multiple_choice')).toBe(true);
      expect(types.has('cloze')).toBe(true);
    });

    it('correctly creates Cloze question with masked target word', () => {
      const clozeQuestion = generateComprehensiveTest(mockVocabList).find(
        (q) => q.type === 'cloze'
      );
      expect(clozeQuestion).toBeDefined();
      if (clozeQuestion) {
        expect(clozeQuestion.prompt).toContain('______');
        expect(clozeQuestion.options).toContain(clozeQuestion.correctAnswer);
        expect(clozeQuestion.options.length).toBe(4);
      }
    });

    it('creates 4 distinct options for every question', () => {
      const questions = generateComprehensiveTest(mockVocabList);
      for (const q of questions) {
        expect(q.options.length).toBe(4);
        // Check uniqueness of options
        const uniqueOptions = new Set(q.options);
        expect(uniqueOptions.size).toBe(4);
        expect(q.options).toContain(q.correctAnswer);
      }
    });
  });

  describe('gradeTest', () => {
    const mockQuestions: QuizQuestion[] = [
      {
        id: 'q1',
        type: 'multiple_choice',
        wordId: 'vocab-1',
        targetWord: 'implement',
        prompt: 'Nghĩa của implement là gì?',
        options: ['triển khai', 'đàm phán', 'phân bổ', 'tuân thủ'],
        correctAnswer: 'triển khai',
      },
      {
        id: 'q2',
        type: 'cloze',
        wordId: 'vocab-2',
        targetWord: 'negotiate',
        prompt: 'We need to ______ better terms.',
        options: ['negotiate', 'implement', 'allocate', 'comply'],
        correctAnswer: 'negotiate',
      },
      {
        id: 'q3',
        type: 'cloze',
        wordId: 'vocab-3',
        targetWord: 'allocate',
        prompt: 'The manager will ______ budget.',
        options: ['allocate', 'implement', 'negotiate', 'comply'],
        correctAnswer: 'allocate',
      },
    ];

    it('returns 100% when all answers are correct', () => {
      const answers = {
        q1: 'triển khai',
        q2: 'negotiate',
        q3: 'allocate',
      };
      const result = gradeTest(mockQuestions, answers);

      expect(result.score).toBe(3);
      expect(result.totalQuestions).toBe(3);
      expect(result.percentage).toBe(100);
      expect(result.incorrectWordIds).toEqual([]);
      expect(result.details.every((d) => d.isCorrect)).toBe(true);
    });

    it('handles mixed results and identifies incorrect words', () => {
      const answers = {
        q1: 'triển khai',     // correct
        q2: 'wrong-answer',    // incorrect
        q3: ' allocate ',      // correct (with whitespace)
      };
      const result = gradeTest(mockQuestions, answers);

      expect(result.score).toBe(2);
      expect(result.totalQuestions).toBe(3);
      expect(result.percentage).toBe(66.7);
      expect(result.incorrectWordIds).toEqual(['vocab-2']);
      expect(result.details[0].isCorrect).toBe(true);
      expect(result.details[1].isCorrect).toBe(false);
      expect(result.details[2].isCorrect).toBe(true);
    });

    it('handles all wrong or missing answers', () => {
      const result = gradeTest(mockQuestions, {});

      expect(result.score).toBe(0);
      expect(result.totalQuestions).toBe(3);
      expect(result.percentage).toBe(0);
      expect(result.incorrectWordIds.sort()).toEqual(['vocab-1', 'vocab-2', 'vocab-3'].sort());
    });

    it('handles empty questions list gracefully', () => {
      const result = gradeTest([], {});
      expect(result.score).toBe(0);
      expect(result.totalQuestions).toBe(0);
      expect(result.percentage).toBe(0);
      expect(result.details).toEqual([]);
      expect(result.incorrectWordIds).toEqual([]);
    });
  });
});
