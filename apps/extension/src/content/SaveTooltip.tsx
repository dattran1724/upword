import { useEffect, useRef, useState } from 'react';

interface EnrichedWord {
  word?: string;
  meaning_vi: string;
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
  const [errorAction, setErrorAction] = useState<'lookup' | 'save' | 'example' | null>(null);
  const [generatingExample, setGeneratingExample] = useState(false);
  const [exampleGenerated, setExampleGenerated] = useState(false);
  const [savedAsDuplicate, setSavedAsDuplicate] = useState(false);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleAutoDismiss = (ms: number) => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(onDismiss, ms);
  };

  const loadTranslation = async () => {
    setState('loading');
    setErrorMsg('');
    setErrorAction(null);
    try {
      const response = await sendBackground<{
        success: boolean;
        duplicate?: boolean;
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
      setErrorAction('lookup');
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
    setErrorMsg('');
    setErrorAction(null);
    try {
      const response = await sendBackground<{
        success: boolean;
        duplicate?: boolean;
        data?: EnrichedWord;
        error?: string;
      }>({
        type: 'SAVE_VOCABULARY',
        payload: {
          word,
          context_sentence: (exampleGenerated ? enriched.context_sentence : contextSentence) || undefined,
          source_url: sourceUrl,
          enriched,
        },
      });
      if (!response.success) throw new Error(response.error || 'Không thể lưu từ.');
      setSavedAsDuplicate(Boolean(response.duplicate));
      setState('success');
      scheduleAutoDismiss(3000);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      setErrorAction('save');
      setState('ready');
    }
  };

  const handleGenerateExample = async () => {
    if (state !== 'ready' || generatingExample) return;
    setGeneratingExample(true);
    setErrorMsg('');
    setErrorAction(null);
    try {
      const response = await sendBackground<{
        success: boolean;
        data?: { context_sentence?: string };
        error?: string;
      }>({
        type: 'GENERATE_WORD_EXAMPLE',
        payload: { word },
      });
      const sentence = response.data?.context_sentence?.trim();
      if (!response.success || !sentence) {
        throw new Error(response.error || 'Không thể tạo câu ví dụ.');
      }
      setEnriched((current) => current
        ? { ...current, context_sentence: sentence }
        : current);
      setExampleGenerated(true);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      setErrorAction('example');
    } finally {
      setGeneratingExample(false);
    }
  };

  if (state === 'success') {
    return (
      <div className="upword-card" role="status" aria-live="polite">
        <div className={`upword-toast ${savedAsDuplicate ? 'upword-toast-duplicate' : 'upword-toast-success'}`}>
          <span aria-hidden="true">✓</span>
          {savedAsDuplicate ? (
            <span>
              Từ <strong>{word}</strong> đã có trong kho — Đã cập nhật ngữ cảnh mới &amp; đẩy vào mục Từ tử huyệt để ôn lại!
            </span>
          ) : (
            <span>Đã lưu: <strong>{word}</strong></span>
          )}
        </div>
      </div>
    );
  }

  return (
    <section className="upword-card" aria-label={`Tra nghĩa từ ${word}`}>
      <header className="upword-header">
        <div className="upword-word">{word}</div>
        <button type="button" className="upword-btn-dismiss" onClick={onDismiss} aria-label="Đóng">
          ×
        </button>
      </header>

      <div className="upword-content">
        {state === 'loading' && (
          <p className="upword-status" role="status" aria-live="polite">
            <span className="upword-spinner" />
            Đang tra nghĩa và ví dụ…
          </p>
        )}

        {(state === 'error' || errorAction === 'save' || errorAction === 'example') && (
          <div className="upword-error" role="alert">
            <p>{errorMsg}</p>
            {errorAction === 'lookup' && (
              <button type="button" className="upword-retry" onClick={() => void loadTranslation()}>
                Thử tra lại
              </button>
            )}
            {errorAction === 'example' && (
              <button type="button" className="upword-retry" onClick={() => void handleGenerateExample()}>
                Thử tạo ví dụ lại
              </button>
            )}
          </div>
        )}

        {enriched && (
          <>
            <div className="upword-section-title">Nghĩa</div>
            <p className="upword-meaning">{enriched.meaning_vi}</p>
            <div className="upword-example">
              <div className="upword-section-title">
                {exampleGenerated
                  ? 'Ví dụ do UpWORD tạo'
                  : contextSentence
                    ? 'Ví dụ theo ngữ cảnh trang'
                    : 'Ví dụ'}
              </div>
              <p>{enriched.context_sentence || contextSentence}</p>
            </div>
          </>
        )}
      </div>

      <div className="upword-row">
        <button
          type="button"
          className="upword-btn-example"
          onClick={() => void handleGenerateExample()}
          disabled={state !== 'ready' || generatingExample}
        >
          {generatingExample ? (
            <>
              <span className="upword-spinner" />
              Đang tạo…
            </>
          ) : (
            'Tạo ví dụ'
          )}
        </button>
        <button
          type="button"
          className="upword-btn-save"
          onClick={() => void handleSave()}
          disabled={state !== 'ready' || generatingExample}
        >
          {state === 'saving' ? (
            <>
              <span className="upword-spinner" />
              Đang lưu…
            </>
          ) : (
            errorAction === 'save' ? 'Thử lưu lại' : '+ Lưu vào UpWORD'
          )}
        </button>
      </div>
    </section>
  );
}
