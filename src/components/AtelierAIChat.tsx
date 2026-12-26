import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Send,
  Square,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import type {
  AgentConversation,
  AgentMessage,
  AgentToolTrace,
  AgentUiAction,
  ArchitecturalBlueprint,
} from '../data/blueprintTypes';

const THREADS_STORAGE_KEY = 'atelier-ai-threads-v1';

const STARTER_PROMPTS = [
  'Audit this house for spatial errors',
  'Design a 2-story desert courtyard villa',
  'Add a home office and widen the living room',
  'Switch to dusk lighting and show the cutaway',
];

interface AtelierAIChatProps {
  buildingName: string;
  currentBlueprint: ArchitecturalBlueprint | null;
  onExecuteAction: (action: AgentUiAction) => void;
  onCaptureViewport: () => string | null;
  onClose: () => void;
}

function loadThreads(): AgentConversation[] {
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t): t is AgentConversation =>
          Boolean(t) &&
          typeof t.id === 'string' &&
          typeof t.title === 'string' &&
          Array.isArray(t.messages)
      )
      .slice(0, 12);
  } catch {
    return [];
  }
}

function saveThreads(threads: AgentConversation[]) {
  try {
    // Strip embedded data URLs before persisting to keep storage lightweight
    const clean = threads.slice(0, 12).map((t) => ({
      ...t,
      messages: t.messages.slice(-40).map((m) => ({
        ...m,
        imageDataUrl: undefined,
        actions: undefined,
      })),
    }));
    window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

function newThread(): AgentConversation {
  return {
    id: `thread-${Date.now()}`,
    title: 'New session',
    messages: [],
    updatedAt: new Date().toISOString(),
  };
}

/** Safe lightweight inline markdown renderer (bold + inline code, no raw HTML). */
function renderInline(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="rounded bg-white/8 px-1 py-0.5 font-mono-num text-[11px] text-[#f7d9ab]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyPrefix}-${idx}`}>{part}</span>;
  });
}

function MarkdownBlock({ text }: { text: string }) {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushList = (key: string) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      elements.push(
        <ol key={key} className="my-1.5 ml-4 flex list-decimal flex-col gap-1 text-[13px] leading-relaxed text-[#e6e1d7]">
          {listItems.map((item, i) => (
            <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ol>
      );
    } else {
      elements.push(
        <ul key={key} className="my-1.5 ml-4 flex list-disc flex-col gap-1 text-[13px] leading-relaxed text-[#e6e1d7]">
          {listItems.map((item, i) => (
            <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-${idx}`);
      return;
    }
    if (/^#{1,3}\s+/.test(line)) {
      flushList(`list-${idx}`);
      const content = line.replace(/^#{1,3}\s+/, '');
      elements.push(
        <h4
          key={`h-${idx}`}
          className="mt-2.5 mb-1 font-display text-[13px] font-semibold tracking-tight text-white"
        >
          {renderInline(content, `h-${idx}`)}
        </h4>
      );
      return;
    }
    if (/^[-*]\s+/.test(line)) {
      if (listItems.length > 0 && listOrdered) flushList(`list-${idx}`);
      listOrdered = false;
      listItems.push(line.replace(/^[-*]\s+/, ''));
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      if (listItems.length > 0 && !listOrdered) flushList(`list-${idx}`);
      listOrdered = true;
      listItems.push(line.replace(/^\d+\.\s+/, ''));
      return;
    }
    flushList(`list-${idx}`);
    elements.push(
      <p key={`p-${idx}`} className="my-1 text-[13px] leading-relaxed text-[#e2ddd4]">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });
  flushList('list-end');

  return <div className="flex flex-col">{elements}</div>;
}

export function AtelierAIChat({
  buildingName,
  currentBlueprint,
  onExecuteAction,
  onCaptureViewport,
  onClose,
}: AtelierAIChatProps) {
  const [threads, setThreads] = useState<AgentConversation[]>(() => {
    const loaded = loadThreads();
    return loaded.length > 0 ? loaded : [newThread()];
  });
  const [activeId, setActiveId] = useState<string>(() => {
    const loaded = loadThreads();
    return loaded.length > 0 ? loaded[0].id : threads[0].id;
  });
  const [showHistory, setShowHistory] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState('');
  const [openThoughts, setOpenThoughts] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const threadsRef = useRef<AgentConversation[]>(threads);
  const saveTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeThread = threads.find((t) => t.id === activeId) ?? threads[0];

  useEffect(() => {
    threadsRef.current = threads;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveThreads(threadsRef.current);
      saveTimerRef.current = null;
    }, 500);
  }, [threads]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeThread.messages, statusLabel, busy]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveThreads(threadsRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  const updateActiveMessages = (updater: (msgs: AgentMessage[]) => AgentMessage[], titleIfEmpty?: string) => {
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== activeThread.id) return t;
        const nextMsgs = updater(t.messages);
        return {
          ...t,
          title:
            t.messages.length === 0 && titleIfEmpty
              ? titleIfEmpty.slice(0, 38)
              : t.title,
          messages: nextMsgs,
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setBusy(false);
    setStatusLabel('');
    const t = newThread();
    setThreads((prev) => [t, ...prev].slice(0, 12));
    setActiveId(t.id);
    setShowHistory(false);
    setAttachment(null);
    textareaRef.current?.focus();
  };

  const handleDeleteThread = (id: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const fresh = newThread();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (activeId === id) setActiveId(remaining[0].id);
      return remaining;
    });
  };

  const handleAttachView = () => {
    const shot = onCaptureViewport();
    if (shot) setAttachment(shot);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachment(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setStatusLabel('');
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? draft).trim();
    if (!text || busy) return;

    const userMsg: AgentMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      imageDataUrl: attachment ?? undefined,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const assistantStub: AgentMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      thinking: '',
      tools: [],
      createdAt: new Date().toISOString(),
    };

    const historyForApi = [...activeThread.messages, userMsg]
      .filter((m) => !m.error && m.text.trim().length > 0)
      .slice(-14)
      .map((m) => ({ role: m.role, text: m.text }));

    const imageToSend = attachment;
    setDraft('');
    setAttachment(null);
    setBusy(true);
    setStatusLabel('Reading current plan…');
    updateActiveMessages((msgs) => [...msgs, userMsg, assistantStub], text);

    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 90_000);

    const patchAssistant = (fn: (m: AgentMessage) => AgentMessage) => {
      updateActiveMessages((msgs) => msgs.map((m) => (m.id === assistantId ? fn(m) : m)));
    };

    try {
      const response = await fetch('/api/architect-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyForApi,
          currentBlueprint,
          imageDataUrl: imageToSend,
        }),
      });

      if (!response.ok || !response.body) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(errPayload?.error || `Request failed (${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx !== -1) {
          const chunk = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          sepIdx = buffer.indexOf('\n\n');

          let eventName = 'message';
          let dataLine = '';
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;

          const payload = JSON.parse(dataLine) as Record<string, unknown>;
          if (eventName === 'status' && typeof payload.label === 'string') {
            setStatusLabel(payload.label);
          } else if (eventName === 'thinking' && typeof payload.text === 'string') {
            const thoughtText = payload.text;
            patchAssistant((m) => ({ ...m, thinking: thoughtText }));
          } else if (eventName === 'tool') {
            const trace = payload as unknown as AgentToolTrace;
            patchAssistant((m) => ({ ...m, tools: [...(m.tools ?? []), trace] }));
          } else if (eventName === 'action') {
            const action = payload as unknown as AgentUiAction;
            onExecuteAction(action);
          } else if (eventName === 'text' && typeof payload.text === 'string') {
            const outText = payload.text;
            patchAssistant((m) => ({ ...m, text: outText }));
          } else if (eventName === 'error' && typeof payload.error === 'string') {
            throw new Error(payload.error);
          }
        }
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        if (timedOut) {
          patchAssistant((m) => ({
            ...m,
            text: 'Request timed out. Please try again with a shorter prompt.',
            error: true,
          }));
        } else {
          patchAssistant((m) => ({
            ...m,
            text: m.text || 'Stopped.',
          }));
        }
      } else {
        const message =
          err instanceof Error ? err.message : 'Unable to complete the request.';
        patchAssistant((m) => ({
          ...m,
          text: message,
          error: true,
        }));
      }
    } finally {
      window.clearTimeout(timeoutId);
      abortRef.current = null;
      setBusy(false);
      setStatusLabel('');
    }
  };

  return (
    <aside
      aria-label="Atelier AI Architect"
      className={`fixed top-[60px] right-3 bottom-3 z-30 flex flex-col overflow-hidden rounded-xl border border-white/12 text-[#f3f1ed] shadow-2xl transition-[width] duration-200 ${
        expanded ? 'w-[760px] max-w-[calc(100vw-24px)]' : 'w-[412px] max-w-[calc(100vw-24px)]'
      }`}
      style={{ backgroundColor: 'rgba(15, 18, 23, 0.96)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Compass className="h-4 w-4 shrink-0 text-[#d9a460]" />
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-semibold text-white">
              Atelier AI
            </h2>
            <p className="truncate text-[10px] text-[#9b9a94]">
              Architect &amp; BIM Co-Pilot · {buildingName}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            title="Conversations"
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
              showHistory
                ? 'bg-[#d9a460]/20 text-[#f7d9ab]'
                : 'text-[#a8a49c] hover:bg-white/8 hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleNewChat}
            title="New conversation"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#a8a49c] hover:bg-white/8 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Compact side drawer' : 'Expand focus view'}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#a8a49c] hover:bg-white/8 hover:text-white"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Atelier AI"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#a8a49c] hover:bg-white/8 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Conversation History Drawer */}
      {showHistory && (
        <div className="border-b border-white/10 bg-[#14181f] px-3 py-2">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]">
            <span>Recent sessions</span>
            <button
              type="button"
              onClick={handleNewChat}
              className="text-[#f7d9ab] hover:underline"
            >
              + New
            </button>
          </div>
          <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
            {threads.map((t) => (
              <div
                key={t.id}
                className={`flex items-center justify-between rounded-md px-2 py-1 text-xs ${
                  t.id === activeThread.id
                    ? 'bg-[#d9a460]/18 text-[#f7d9ab]'
                    : 'text-[#d4cfc6] hover:bg-white/6'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(t.id);
                    setShowHistory(false);
                  }}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {t.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteThread(t.id)}
                  aria-label="Delete session"
                  className="ml-2 text-[#8d8a82] hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Messages Area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-4"
      >
        {activeThread.messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center">
            <div className="mx-auto flex w-full max-w-md flex-col items-start">
              <p className="font-mono-num text-[10px] uppercase tracking-widest text-[#d9a460]">
                Studio Intelligence
              </p>
              <h3 className="mt-1 font-display text-lg font-semibold leading-snug text-white">
                How should we design or improve this building?
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#a8a49c]">
                Inspect plans, audit stair and window geometry, add or resize rooms, restyle materials, or attach a 3D view for visual critique. Every edit updates the live model.
              </p>
              <div className="mt-4 flex w-full flex-col divide-y divide-white/8 border-t border-b border-white/8">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="flex items-center justify-between py-2.5 text-left text-xs text-[#e6e1d7] transition-colors hover:text-[#f7d9ab]"
                  >
                    <span>{prompt}</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#8d8a82]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className={`mx-auto flex flex-col gap-5 ${expanded ? 'max-w-2xl' : 'w-full'}`}>
            {activeThread.messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex flex-col items-end gap-1.5">
                    {msg.imageDataUrl && (
                      <img
                        src={msg.imageDataUrl}
                        alt="Attached architectural view"
                        className="max-h-36 rounded-lg border border-white/15 object-cover"
                      />
                    )}
                    <div className="max-w-[88%] rounded-xl bg-white/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-white">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              const thoughtOpen = Boolean(openThoughts[msg.id]);
              return (
                <div key={msg.id} className="flex flex-col gap-2">
                  {/* Real Reasoning Summary Disclosure */}
                  {msg.thinking && (
                    <div className="border-l-2 border-[#d9a460]/45 pl-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenThoughts((prev) => ({
                            ...prev,
                            [msg.id]: !prev[msg.id],
                          }))
                        }
                        className="flex items-center gap-1 text-[11px] font-medium text-[#b9b4aa] hover:text-[#f7d9ab]"
                      >
                        {thoughtOpen ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                        <span>Thought process</span>
                      </button>
                      {thoughtOpen && (
                        <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-[#a8a49c]">
                          {msg.thinking}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Tool Execution Trace Rows */}
                  {msg.tools && msg.tools.length > 0 && (
                    <div className="flex flex-col gap-1">
                      {msg.tools.map((tool) => (
                        <div
                          key={tool.id}
                          className="flex items-baseline gap-2 border-l-2 border-white/12 pl-2.5 text-[11px]"
                        >
                          {tool.status === 'done' ? (
                            <Check className="h-3 w-3 shrink-0 translate-y-0.5 text-emerald-400" />
                          ) : (
                            <AlertTriangle className="h-3 w-3 shrink-0 translate-y-0.5 text-amber-300" />
                          )}
                          <span className="shrink-0 font-medium text-[#d4cfc6]">
                            {tool.label}
                          </span>
                          <span className="truncate font-mono-num text-[10px] text-[#8d8a82]">
                            {tool.summary}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Reply Content */}
                  {msg.error ? (
                    <div className="flex flex-col gap-2 rounded-lg border border-amber-400/35 bg-amber-500/8 px-3 py-2 text-xs text-amber-200">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{msg.text}</span>
                      </div>
                      {!busy && (
                        <button
                          type="button"
                          onClick={() => {
                            const idx = activeThread.messages.findIndex((x) => x.id === msg.id);
                            const prevUser = [...activeThread.messages]
                              .slice(0, idx >= 0 ? idx : activeThread.messages.length)
                              .reverse()
                              .find((x) => x.role === 'user');
                            if (prevUser?.text) {
                              handleSend(prevUser.text);
                            }
                          }}
                          className="flex w-fit items-center gap-1 rounded-md border border-amber-300/35 bg-amber-500/12 px-2 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/20"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  ) : msg.text ? (
                    <MarkdownBlock text={msg.text} />
                  ) : busy ? (
                    <div className="flex items-center gap-2 text-xs text-[#a8a49c]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9a460]" />
                      <span>{statusLabel || 'Working…'}</span>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-white/10 bg-[#12161c] p-3">
        {attachment && (
          <div className="mb-2 flex items-center gap-2">
            <div className="relative">
              <img
                src={attachment}
                alt="Attachment preview"
                className="h-12 w-16 rounded-md border border-white/20 object-cover"
              />
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove attachment"
                className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#111419] text-white ring-1 ring-white/25 hover:bg-rose-500"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
            <span className="text-[11px] text-[#a8a49c]">Image attached for inspection</span>
          </div>
        )}

        <div className="flex flex-col rounded-lg border border-white/14 bg-[#0d1015] p-2 focus-within:border-[#d9a460]/70">
          <textarea
            ref={textareaRef}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Ask to audit, resize, add rooms, restyle, or design a new house…"
            className="w-full resize-none bg-transparent text-[13px] leading-snug text-white placeholder-[#7d7971] focus:outline-none"
          />
          <div className="mt-1.5 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleAttachView}
                title="Attach live 3D viewport snapshot"
                className="flex h-7 items-center gap-1 rounded px-2 text-[11px] text-[#b9b4aa] hover:bg-white/8 hover:text-white"
              >
                <Camera className="h-3.5 w-3.5 text-[#d9a460]" />
                <span>3D View</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload floor plan image"
                className="flex h-7 items-center gap-1 rounded px-2 text-[11px] text-[#b9b4aa] hover:bg-white/8 hover:text-white"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#d9a460]" />
                <span>Plan</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {busy ? (
              <button
                type="button"
                onClick={handleStop}
                className="flex h-7 items-center gap-1 rounded-md bg-white/12 px-2.5 text-[11px] font-medium text-white hover:bg-white/20"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!draft.trim()}
                className="flex h-7 items-center gap-1 rounded-md bg-[#d9a460] px-2.5 text-[11px] font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3 w-3" />
                <span>Send</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
