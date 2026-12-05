export type PartOfSpeech = 'n' | 'v' | 'adj' | 'adv' | 'phrase' | string;

export interface WordFamilyItem {
  word: string;
  pos: string;
  meaning: string;
}

export interface VocabularyItem {
  id: string;
  user_id: string;
  word: string;
  phonetic?: string | null;
  audio_url?: string | null;
  part_of_speech?: string | null;
  meaning_vi: string;
  meanings_vi?: string[] | null;
  toeic_context_meaning?: string | null;
  context_sentence?: string | null;
  source_url?: string | null;
  word_family?: WordFamilyItem[] | null;
  collocations?: string[] | null;
  synonyms?: string[] | null;
  repetitions: number;
  interval: number;
  ease_factor: number;
  wrong_count?: number;
  next_review_at: string;
  created_at: string;
}

// Backward-compatible alias
export type Vocabulary = VocabularyItem;

export interface EnrichVocabResponse {
  word: string;
  phonetic?: string | null;
  audio_url?: string | null;
  part_of_speech?: string | null;
  meaning_vi: string;
  meanings_vi?: string[];
  toeic_context_meaning?: string | null;
  context_sentence?: string | null;
  word_family?: WordFamilyItem[];
  collocations?: string[];
  synonyms?: string[];
}

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface SM2State {
  repetitions: number;
  interval: number;
  easeFactor: number;
}

export interface SM2Result {
  repetitions: number;
  interval: number;
  easeFactor: number;
  nextReviewAt: string;
}

// Backward-compatible SRS grade
export type SRSGrade = 0 | 1 | 2 | 3; // 0: Again, 1: Hard, 2: Good, 3: Easy

export interface SRSCalculationResult {
  interval: number;
  repetitions: number;
  ease_factor: number;
  next_review_at: Date;
}

export type QuestionType = 'multiple_choice' | 'cloze' | 'cloze_typing' | 'audio_dictation';

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  wordId: string;
  targetWord: string;
  prompt: string;
  options: string[];
  correctAnswer: string;
  contextSentence?: string | null;
  explanation?: string;
}

export interface QuestionResultDetail {
  questionId: string;
  wordId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation?: string;
}

export interface QuizResult {
  score: number;
  totalQuestions: number;
  percentage: number;
  details: QuestionResultDetail[];
  incorrectWordIds: string[];
}
