/**
 * Content Script — injected into every web page
 *
 * Architecture:
 * - Uses Shadow DOM to prevent host-page CSS from leaking into our UI
 * - Renders a floating React "Save Word" tooltip near the text selection
 * - On save: sends SAVE_VOCABULARY to background service worker via chrome.runtime.sendMessage
 * - Shows in-Shadow-DOM toast feedback (success / error)
 *
 * Flow:
 *   User selects text → mouseup → valid word (1–50 chars) → inject Shadow DOM host →
 *   render SaveTooltip → user clicks "Lưu" → sendMessage(SAVE_VOCABULARY) →
 *   background enriches + saves → toast shown → auto-dismiss after 3s
 */

import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { extractContextSentence } from '@upword/shared';
import SaveTooltip from './SaveTooltip';

let shadowHost: HTMLDivElement | null = null;
let tooltipRoot: Root | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function getOrCreateShadowHost(): { host: HTMLDivElement; shadow: ShadowRoot } {
  if (!shadowHost) {
    shadowHost = document.createElement('div');
    shadowHost.id = 'upword-extension-root';
    Object.assign(shadowHost.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      zIndex: '2147483647',
      pointerEvents: 'none',
    });

    const shadow = shadowHost.attachShadow({ mode: 'open' });

    // Inject Tailwind-compatible reset + our styles into the shadow root
    const style = document.createElement('style');
    style.textContent = SHADOW_STYLES;
    shadow.appendChild(style);

    document.documentElement.appendChild(shadowHost);
    return { host: shadowHost, shadow };
  }

  return { host: shadowHost, shadow: shadowHost.shadowRoot! };
}

function dismissTooltip() {
  if (hideTimer) clearTimeout(hideTimer);
  if (!shadowHost) return;
  const shadow = shadowHost.shadowRoot;
  if (!shadow) return;
  const container = shadow.getElementById('upword-tooltip-container');
  if (container) {
    const rootAtDismiss = tooltipRoot;
    container.style.opacity = '0';
    container.style.transform = 'translateY(-6px)';
    setTimeout(() => {
      if (tooltipRoot === rootAtDismiss && rootAtDismiss) {
        rootAtDismiss.unmount();
        tooltipRoot = null;
      }
      container.remove();
    }, 200);
  }
}

document.addEventListener('mouseup', (e) => {
  if (shadowHost?.contains(e.target as Node)) return;
  // Small delay to let the browser finalise the selection
  setTimeout(() => handleMouseUp(e), 50);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dismissTooltip();
});

async function handleMouseUp(_e: MouseEvent) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) {
    // Click on something else – remove tooltip
    dismissTooltip();
    return;
  }

  const selectedText = selection.toString().trim();

  // Only accept English selections containing 1–4 words.
  const words = selectedText
    .replace(/[“”"'()[\]{}]/g, '')
    .trim()
    .split(/\s+/);
  if (words.length < 1 || words.length > 4) return;
  if (!words.every((word) => /^[A-Za-z]+(?:[-'][A-Za-z]+)*[.!?]?$/u.test(word))) return;

  // Prefer a semantic block containing the selection for a complete sentence.
  let contextElement = selection.anchorNode?.parentElement;
  const preferred = contextElement?.closest<HTMLElement>('p, article, li, blockquote, td, dd, h1, h2, h3');
  if (preferred) contextElement = preferred;
  const pageText = contextElement?.innerText || contextElement?.textContent || selectedText;
  const contextSentence = extractContextSentence(pageText, selectedText);

  // Get bounding rect of selection to position tooltip
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();

  renderTooltip({
    word: selectedText,
    contextSentence,
    sourceUrl: window.location.href,
    selectionRect: rect,
  });
}

function renderTooltip(opts: {
  word: string;
  contextSentence: string;
  sourceUrl: string;
  selectionRect: DOMRect;
}) {
  const { shadow } = getOrCreateShadowHost();

  // Remove any existing tooltip container
  const previousContainer = shadow.getElementById('upword-tooltip-container');
  if (previousContainer) {
    tooltipRoot?.unmount();
    tooltipRoot = null;
    previousContainer.remove();
  }

  const container = document.createElement('div');
  container.id = 'upword-tooltip-container';
  const margin = 8;
  const gap = 8;
  const tooltipWidth = Math.min(360, window.innerWidth - margin * 2);
  const left = Math.max(
    margin,
    Math.min(opts.selectionRect.left, window.innerWidth - tooltipWidth - margin),
  );
  const spaceBelow = window.innerHeight - opts.selectionRect.bottom - gap - margin;
  const spaceAbove = opts.selectionRect.top - gap - margin;
  const placeBelow = spaceBelow >= spaceAbove;
  const availableHeight = Math.max(
    120,
    Math.min(window.innerHeight - margin * 2, placeBelow ? spaceBelow : spaceAbove),
  );
  const top = placeBelow
    ? opts.selectionRect.bottom + gap
    : Math.max(margin, opts.selectionRect.top - gap - availableHeight);
  container.style.cssText = `
    position: fixed;
    left: ${left}px;
    top: ${top}px;
    width: ${tooltipWidth}px;
    --upword-max-height: ${availableHeight}px;
    pointer-events: all;
    opacity: 0;
    transform: translateY(-6px);
    transition: opacity 150ms ease, transform 150ms ease;
  `;

  shadow.appendChild(container);

  // Animate in
  requestAnimationFrame(() => {
    container.style.opacity = '1';
    container.style.transform = 'translateY(0)';
  });

  tooltipRoot = createRoot(container);
  tooltipRoot.render(
    <SaveTooltip
      word={opts.word}
      contextSentence={opts.contextSentence}
      sourceUrl={opts.sourceUrl}
      onDismiss={dismissTooltip}
    />
  );
}

// ─── Scoped Styles for Shadow DOM ─────────────────────────────────────────────
// Since Tailwind won't auto-inject into shadow roots, we inline the minimal
// reset + utility classes we actually use in SaveTooltip.
const SHADOW_STYLES = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :host { all: initial; font-family: 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif; }

  .upword-card {
    display: flex;
    flex-direction: column;
    max-height: var(--upword-max-height);
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 18px;
    box-shadow: 0 10px 40px rgba(15,23,42,0.12), 0 2px 8px rgba(15,23,42,0.06);
    padding: 16px;
    color: #0f172a;
    font: 14px/1.5 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif;
    line-height: 1.5;
    user-select: none;
    overflow: hidden;
  }

  .upword-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .upword-section-title {
    margin: 10px 0 5px;
    color: #475569;
    font-size: 12px;
    font-weight: 700;
  }

  .upword-word {
    font-size: 20px;
    font-weight: 700;
    color: #0f172a;
    overflow-wrap: anywhere;
  }

  .upword-content {
    min-height: 0;
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .upword-meaning {
    color: #334155;
    font-size: 13px;
  }

  .upword-status .upword-spinner {
    border-color: #cbd5e1;
    border-top-color: #10b981;
  }

  .upword-example {
    margin-top: 10px;
    padding: 10px 12px;
    border: 1px solid #bae6fd;
    border-radius: 12px;
    background: #f0f9ff;
    color: #334155;
    font-size: 13px;
  }

  .upword-example .upword-section-title {
    margin: 0 0 4px;
    color: #0369a1;
  }

  .upword-status {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 18px 4px;
    color: #475569;
    font-size: 13px;
  }

  .upword-error {
    padding: 10px 12px;
    border-radius: 12px;
    background: #fff1f2;
    color: #be123c;
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .upword-retry {
    margin-top: 8px;
    padding: 5px 10px;
    border: 1px solid #fecdd3;
    border-radius: 8px;
    background: #ffffff;
    color: #be123c;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .upword-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
    flex-shrink: 0;
  }

  .upword-btn-example,
  .upword-btn-save {
    flex: 1;
    color: #ffffff;
    border: none;
    border-radius: 10px;
    padding: 8px 14px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 150ms ease;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .upword-btn-example { background: #0284c7; }
  .upword-btn-example:hover { background: #0369a1; }
  .upword-btn-example:disabled { background: #94a3b8; cursor: not-allowed; }
  .upword-btn-save { background: #10b981; }
  .upword-btn-save:hover { background: #059669; }
  .upword-btn-save:disabled { background: #94a3b8; cursor: not-allowed; }

  .upword-btn-dismiss {
    background: transparent;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 2px 8px;
    font-size: 20px;
    line-height: 1.2;
    color: #64748b;
    cursor: pointer;
    transition: background-color 150ms ease, color 150ms ease;
  }
  .upword-btn-dismiss:hover { background: #f1f5f9; color: #0f172a; }
  .upword-btn-example:focus-visible, .upword-btn-save:focus-visible,
  .upword-btn-dismiss:focus-visible, .upword-retry:focus-visible {
    outline: 3px solid #0ea5e9;
    outline-offset: 2px;
  }

  .upword-toast {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 13px;
    font-weight: 500;
    animation: upword-fadein 0.2s ease;
  }
  .upword-toast-success { background: #ecfdf5; color: #065f46; }
  .upword-toast-duplicate { background: #fffbeb; color: #92400e; }
  .upword-toast-error   { background: #fff1f2; color: #9f1239; }

  .upword-spinner {
    width: 14px; height: 14px;
    border: 2px solid rgba(255,255,255,0.4);
    border-top-color: #fff;
    border-radius: 50%;
    animation: upword-spin 0.7s linear infinite;
  }

  @keyframes upword-spin {
    to { transform: rotate(360deg); }
  }
  @keyframes upword-fadein {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
  }
`;
