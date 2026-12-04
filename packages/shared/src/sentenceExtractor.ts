// Common English abbreviations that end with a dot and shouldn't trigger sentence splitting
const ABBREVIATIONS = new Set([
  'mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'sr.', 'jr.',
  'inc.', 'ltd.', 'corp.', 'co.',
  'e.g.', 'i.e.', 'vs.', 'etc.', 'approx.', 'est.',
  'dept.', 'no.', 'fig.',
  'jan.', 'feb.', 'mar.', 'apr.', 'jun.', 'jul.', 'aug.', 'sep.', 'sept.', 'oct.', 'nov.', 'dec.',
  'a.m.', 'p.m.', 'u.s.', 'u.k.', 'e.u.'
]);

/**
 * Checks if a dot at index `dotIndex` is part of a common abbreviation or decimal number.
 */
function isNonSentenceDot(text: string, dotIndex: number): boolean {
  // Check decimal numbers like 3.14, $99.99
  const prevChar = dotIndex > 0 ? text[dotIndex - 1] : '';
  const nextChar = dotIndex < text.length - 1 ? text[dotIndex + 1] : '';
  if (/\d/.test(prevChar) && /\d/.test(nextChar)) {
    return true;
  }

  // Extract the word token preceding and including this dot
  let wordStart = dotIndex;
  while (wordStart > 0 && !/\s|[()\[\]{}"'“”‘’]/.test(text[wordStart - 1])) {
    wordStart--;
  }

  const tokenWithDot = text.slice(wordStart, dotIndex + 1).toLowerCase().replace(/^[(\["'“‘]+/, '');
  if (ABBREVIATIONS.has(tokenWithDot)) {
    return true;
  }

  // Handle multi-dot patterns like e.g., i.e., u.s.a.
  if (/^([a-z]\.)+$/i.test(tokenWithDot)) {
    return true;
  }

  return false;
}

/**
 * Trích xuất chính xác trọn vẹn câu văn bao quanh từ được bôi đen.
 * Xử lý chuẩn dấu chấm câu ., !, ?, \n và các từ viết tắt phổ biến như Mr., Inc., e.g.
 *
 * @param fullText Đoạn văn bản chứa từ
 * @param selectedWord Từ hoặc cụm từ được chọn
 * @returns Trọn vẹn câu văn chứa từ đó
 */
export function extractContextSentence(fullText: string, selectedWord: string): string {
  if (!fullText || !selectedWord) {
    return (fullText || '').trim();
  }

  const cleanFullText = fullText.replace(/\r\n/g, '\n');
  const targetLower = selectedWord.trim().toLowerCase();
  if (!targetLower) {
    return cleanFullText.trim();
  }

  // Find position of the selected word in the text (case-insensitive)
  const wordIndex = cleanFullText.toLowerCase().indexOf(targetLower);
  if (wordIndex === -1) {
    return cleanFullText.trim();
  }

  const wordEndIndex = wordIndex + targetLower.length;

  // 1. Scan backward for sentence start
  let startIndex = 0;
  for (let i = wordIndex - 1; i >= 0; i--) {
    const char = cleanFullText[i];
    if (char === '\n') {
      startIndex = i + 1;
      break;
    }
    if (char === '!' || char === '?') {
      startIndex = i + 1;
      break;
    }
    if (char === '.') {
      if (!isNonSentenceDot(cleanFullText, i)) {
        startIndex = i + 1;
        break;
      }
    }
  }

  // 2. Scan forward for sentence end
  let endIndex = cleanFullText.length;
  for (let i = wordEndIndex; i < cleanFullText.length; i++) {
    const char = cleanFullText[i];
    if (char === '\n') {
      endIndex = i;
      break;
    }
    if (char === '!' || char === '?') {
      endIndex = i + 1;
      break;
    }
    if (char === '.') {
      if (!isNonSentenceDot(cleanFullText, i)) {
        endIndex = i + 1;
        break;
      }
    }
  }

  // Extract, trim, and normalize multiple inner spaces
  const extracted = cleanFullText.slice(startIndex, endIndex).trim();
  return extracted.replace(/[ \t]+/g, ' ');
}
