/**
 * Phát âm thông minh cho từ vựng:
 * Ưu tiên phát audio_url (Free Dictionary API), nếu lỗi hoặc null thì tự động fallback
 * mượt mà sang Web Speech API (window.speechSynthesis giọng en-US).
 *
 * @param word Từ tiếng Anh cần phát âm
 * @param audioUrl Đường dẫn file audio (nếu có)
 */
export function playWordAudio(word: string, audioUrl?: string | null): Promise<void> {
  return new Promise((resolve) => {
    if (!word && !audioUrl) {
      resolve();
      return;
    }

    // 1. Try playing audioUrl first
    if (audioUrl) {
      try {
        const audio = new Audio(audioUrl);
        let settled = false;
        let timeoutId = 0;
        const finishFallback = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutId);
          fallbackSpeechSynthesis(word).then(resolve);
        };
        timeoutId = window.setTimeout(finishFallback, 1200);
        audio.onended = () => {
          settled = true;
          window.clearTimeout(timeoutId);
          resolve();
        };
        audio.onerror = finishFallback;
        audio.play().catch(() => {
          finishFallback();
        });
        return;
      } catch {
        fallbackSpeechSynthesis(word).then(resolve);
        return;
      }
    }

    // 2. Fallback to Web Speech API
    fallbackSpeechSynthesis(word).then(resolve);
  });
}

/**
 * Fallback phát âm bằng Web Speech API giọng en-US
 */
function fallbackSpeechSynthesis(word: string): Promise<void> {
  return new Promise((resolve) => {
    if (!word || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    try {
      // Cancel previous utterances to avoid speech queuing lag
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = 'en-US';
      utterance.rate = 0.9;

      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();

      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

// Backward-compatible alias
export const playPronunciation = (audioUrl?: string | null, word?: string) =>
  playWordAudio(word || '', audioUrl);
