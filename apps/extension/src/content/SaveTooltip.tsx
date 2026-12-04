import { useEffect, useRef, useState } from 'react';

interface EnrichedWord {
  word?: string;
  meaning_vi: string;
  meanings_vi?: string[];
  toeic_context_meaning?: string | null;
  context_sentence?: string | null;
  [key: string]: unknown;
}

interface Props {
  word: string;
  contextSentence: string;
  sourceUrl: string;
  onDismiss: () => void;
}

type State = 'loading' | 'ready' | 'saving' | 'success' | 'error';

function sendBackground<T>(message: object): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response as T);
    });
  });
}

export default function SaveTooltip({ word, contextSentence, sourceUrl, onDismiss }: Props) {
  const [state, setState] = useState<State>('loading');
  const [enriched, setEnriched] = useState<EnrichedWord | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleAutoDismiss = (ms: number) => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(onDismiss, ms);
  };

  const loadTranslation = async () => {
    setState('loading');
    setErrorMsg('');
    try {
      const response = await sendBackground<{
        success: boolean;
        data?: EnrichedWord;
        error?: string;
      }>({
        type: 'ENRICH_VOCABULARY',
        payload: {
          word,
          context_sentence: contextSentence || undefined,
          source_url: sourceUrl,
        },
      });
      if (!response.success || !response.data) {
        throw new Error(response.error || 'Không thể dịch từ này.');
      }
      setEnriched(response.data);
      setState('ready');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      setState('error');
    }
  };

  useEffect(() => {
    void loadTranslation();
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, []);

  const handleSave = async () => {
    if (!enriched || state !== 'ready') return;
    setState('saving');
    try {
      const response = await sendBackground<{
        success: boolean;
        data?: EnrichedWord;
        error?: string;
      }>({
        type: 'SAVE_VOCABULARY',
        payload: {
          word,
          context_sentence: contextSentence || undefined,
          source_url: sourceUrl,
          enriched,
        },
      });
      if (!response.success) throw new Error(response.error || 'Không thể lưu từ.');
      setState('success');
      scheduleAutoDismiss(3000);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      setState('error');
    }
  };

  if (state === 'success') {
    return (
      <div className="upword-card" role="status" aria-live="polite">
        <div className="upword-toast upword-toast-success">
          <span aria-hidden="true">✓</span>
          <span>Đã lưu: <strong>{word}</strong></span>
        </div>
      </div>
    );
  }

  const meanings = enriched?.meanings_vi?.length
    ? enriched.meanings_vi
    : enriched?.meaning_vi
      ? [enriched.meaning_vi]
      : [];

  return (
    <section className="upword-card" aria-label={`Tra nghĩa từ ${word}`}>
      <header className="upword-header">
        <div className="upword-word">{word}</div>
        <button type="button" className="upword-btn-dismiss" onClick={onDismiss} aria-label="Đóng">
          ×
        </button>
      </header>

      {state === 'loading' && (
        <p className="upword-status" role="status" aria-live="polite">
          <span className="upword-spinner" />
          Đang tra nghĩa đầy đủ…
        </p>
      )}

      {state === 'error' && (
        <div className="upword-error" role="alert">
          <p>{errorMsg}</p>
          <button type="button" className="upword-retry" onClick={() => void loadTranslation()}>
            Thử tra lại
          </button>
        </div>
      )}

      {enriched && (
        <>
          <div className="upword-section-title">Các nghĩa phổ biến</div>
          <ol className="upword-meanings">
            {meanings.map((meaning, index) => (
              <li key={`${index}-${meaning}`}>
                <span className="upword-meaning-index">{index + 1}.</span>
                <span>{meaning}</span>
              </li>
            ))}
          </ol>

          <div className="upword-context-panel">
            <div className="upword-section-title">Nghĩa trong ngữ cảnh này</div>
            <p>{enriched.toeic_context_meaning || enriched.meaning_vi}</p>
            {(enriched.context_sentence || contextSentence) && (
              <p className="upword-context-sentence">
                “{enriched.context_sentence || contextSentence}”
              </p>
            )}
          </div>
        </>
      )}

      <div className="upword-row">
        <button
          type="button"
          className="upword-btn-save"
          onClick={() => void handleSave()}
          disabled={state !== 'ready'}
        >
          {state === 'saving' ? (
            <>
              <span className="upword-spinner" />
              Đang lưu…
            </>
          ) : (
            '+ Lưu vào UpWORD'
          )}
        </button>
      </div>
    </section>
  );
}
