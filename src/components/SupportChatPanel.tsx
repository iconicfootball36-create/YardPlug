import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Check,
  CheckCircle2,
  Headphones,
  Pencil,
  Reply,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useMarketplace } from '../app/MarketplaceContext';
import { db } from '../lib/firebase';
import { SupportMessage, SupportSenderRole, SupportThread } from '../types/marketplace';
import { createSafeId } from '../utils/format';
import { formatRelativeTime, toIsoString } from '../utils/time';

const TOPIC_OPTIONS = [
  'Order / delivery help',
  'Verification & Blue Tick',
  'YardPlug Promote',
  'Account & store support',
] as const;

const SWIPE_REPLY_THRESHOLD = 44;
const SWIPE_MAX_OFFSET = 72;

interface SupportChatPanelProps {
  threadId: string;
  thread: SupportThread | null;
  viewerRole: SupportSenderRole;
  emptyHeadline?: string;
  emptyDescription?: string;
  className?: string;
}

export const SupportChatPanel: React.FC<SupportChatPanelProps> = ({
  threadId,
  thread,
  viewerRole,
  emptyHeadline = 'Chat directly with YardPlug Admin',
  emptyDescription = 'Send a message anytime — even if you need help with your store, verification, promotions, or an order.',
  className = '',
}) => {
  const {
    firebaseUser,
    profile,
    isDemoMode,
    sendSupportMessage,
    editSupportMessage,
    deleteSupportMessage,
    markSupportThreadRead,
    updateSupportThreadStatus,
  } = useMarketplace();

  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [pendingByThread, setPendingByThread] = useState<Record<string, SupportMessage[]>>({});
  const [demoMessagesByThread, setDemoMessagesByThread] = useState<Record<string, SupportMessage[]>>({});
  const [loading, setLoading] = useState<boolean>(Boolean(thread));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const [selectedTopic, setSelectedTopic] = useState<string>(thread?.subject || TOPIC_OPTIONS[0]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [replyingTo, setReplyingTo] = useState<SupportMessage | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const [swipeState, setSwipeState] = useState<{ id: string; offset: number } | null>(null);
  const swipeSessionRef = useRef<{
    id: string;
    mine: boolean;
    startX: number;
    startY: number;
    locked: 'horizontal' | 'vertical' | null;
    triggered: boolean;
    offset: number;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messageRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const currentUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';

  useEffect(() => {
    setSelectedTopic(thread?.subject || TOPIC_OPTIONS[0]);
  }, [thread?.subject, threadId]);

  useEffect(() => {
    setReplyingTo(null);
    setEditingMsgId(null);
    setEditingText('');
    setConfirmDeleteId(null);
    setSendError(null);
    setSwipeState(null);
    swipeSessionRef.current = null;
  }, [threadId]);

  // Mark thread read for viewer
  const unreadForViewer = thread
    ? viewerRole === 'admin'
      ? thread.adminUnreadCount
      : thread.userUnreadCount
    : 0;

  useEffect(() => {
    if (!threadId || !thread || unreadForViewer <= 0) return;
    void markSupportThreadRead(threadId, viewerRole);
  }, [markSupportThreadRead, thread, threadId, unreadForViewer, viewerRole]);

  // Real-time messages listener
  useEffect(() => {
    setLoadError(null);
    if (!threadId) {
      setMessages([]);
      setLoading(false);
      return;
    }
    if (!firebaseUser || isDemoMode) {
      setMessages(demoMessagesByThread[threadId] ?? []);
      setLoading(false);
      return;
    }
    if (!thread) {
      setMessages([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = onSnapshot(
      query(
        collection(db, 'supportThreads', threadId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(120)
      ),
      (snap) => {
        setLoadError(null);
        const newestFirst = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            senderUid: String(data.senderUid || ''),
            senderName: String(data.senderName || 'User'),
            senderRole: (data.senderRole === 'admin' ? 'admin' : 'user') as SupportSenderRole,
            text: String(data.text || ''),
            replyToId: data.replyToId ? String(data.replyToId) : undefined,
            replyToSenderName: data.replyToSenderName ? String(data.replyToSenderName) : undefined,
            replyToText: data.replyToText ? String(data.replyToText) : undefined,
            editedAt: data.editedAt ? toIsoString(data.editedAt) : undefined,
            updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
            createdAt: toIsoString(data.createdAt),
            hasPendingTimestamp: !data.createdAt,
          };
        });
        const confirmed = newestFirst.filter((m) => !m.hasPendingTimestamp).reverse();
        const unresolved = newestFirst.filter((m) => m.hasPendingTimestamp).reverse();
        const ordered: SupportMessage[] = [...confirmed, ...unresolved].map(
          ({ hasPendingTimestamp: _ignored, ...rest }) => rest
        );
        const confirmedIds = new Set(ordered.map((m) => m.id));
        setMessages(ordered);
        setLoading(false);
        setPendingByThread((prev) => {
          const existing = prev[threadId];
          if (!existing || existing.length === 0) return prev;
          const remaining = existing.filter((p) => !confirmedIds.has(p.id));
          if (remaining.length === existing.length) return prev;
          return { ...prev, [threadId]: remaining };
        });
      },
      (err) => {
        console.warn('Support messages listener error:', err);
        setLoadError('Could not load support chat messages. Try refreshing the page.');
        setLoading(false);
      }
    );
    return unsub;
  }, [demoMessagesByThread, firebaseUser, isDemoMode, thread, threadId]);

  const renderedMessages = useMemo(() => {
    const pending = pendingByThread[threadId] || [];
    if (pending.length === 0) return messages;
    const seen = new Set(messages.map((m) => m.id));
    const extra = pending.filter((p) => !seen.has(p.id));
    return extra.length > 0 ? [...messages, ...extra] : messages;
  }, [messages, pendingByThread, threadId]);

  const prevCountRef = useRef(0);
  useEffect(() => {
    if (renderedMessages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevCountRef.current = renderedMessages.length;
  }, [renderedMessages.length]);

  useEffect(() => {
    prevCountRef.current = 0;
  }, [threadId]);

  const isMine = (msg: SupportMessage) =>
    msg.senderRole === viewerRole || (Boolean(currentUid) && msg.senderUid === currentUid);

  const canModifyMessage = (msg: SupportMessage) =>
    Boolean(currentUid) &&
    (msg.senderUid === currentUid || (viewerRole === 'admin' && msg.senderRole === 'admin'));

  const handleSelectReply = (msg: SupportMessage) => {
    setReplyingTo(msg);
    setEditingMsgId(null);
    setConfirmDeleteId(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const scrollToMessage = (targetId: string) => {
    const el = messageRowRefs.current[targetId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === targetId ? null : prev));
    }, 1500);
  };

  const handleTouchStart = (msg: SupportMessage, mine: boolean, e: React.TouchEvent) => {
    if (editingMsgId === msg.id || deletingMsgId === msg.id || e.touches.length !== 1) return;
    const touch = e.touches[0];
    swipeSessionRef.current = {
      id: msg.id,
      mine,
      startX: touch.clientX,
      startY: touch.clientY,
      locked: null,
      triggered: false,
      offset: 0,
    };
  };

  const handleTouchMove = (msg: SupportMessage, e: React.TouchEvent) => {
    const session = swipeSessionRef.current;
    if (!session || session.id !== msg.id || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - session.startX;
    const dy = touch.clientY - session.startY;

    if (!session.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        session.locked = 'vertical';
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
        session.locked = 'horizontal';
      } else {
        return;
      }
    }
    if (session.locked !== 'horizontal') return;

    const rawOffset = session.mine
      ? Math.max(-SWIPE_MAX_OFFSET, Math.min(0, dx))
      : Math.max(0, Math.min(SWIPE_MAX_OFFSET, dx));
    session.offset = rawOffset;
    setSwipeState({ id: msg.id, offset: rawOffset });

    if (!session.triggered && Math.abs(rawOffset) >= SWIPE_REPLY_THRESHOLD) {
      session.triggered = true;
      handleSelectReply(msg);
    }
  };

  const handleTouchEnd = (msgId: string) => {
    const session = swipeSessionRef.current;
    if (!session || session.id !== msgId) return;
    swipeSessionRef.current = null;
    setSwipeState(null);
  };

  const handleSend = async (e?: React.FormEvent, presetText?: string) => {
    if (e) e.preventDefault();
    const textToSend = (presetText ?? draft).trim();
    if (!textToSend || sending || !profile) return;

    setSending(true);
    setSendError(null);
    const optimisticId = createSafeId('supmsg');
    const replyPayload = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.senderName,
          text: replyingTo.text,
        }
      : undefined;

    const optimisticMsg: SupportMessage = {
      id: optimisticId,
      senderUid: currentUid,
      senderName: viewerRole === 'admin' ? 'YardPlug Support' : profile.displayName || 'You',
      senderRole: viewerRole,
      text: textToSend,
      replyToId: replyPayload?.id,
      replyToSenderName: replyPayload?.senderName,
      replyToText: replyPayload?.text,
      createdAt: new Date().toISOString(),
    };

    if (!firebaseUser || isDemoMode) {
      setDemoMessagesByThread((prev) => ({
        ...prev,
        [threadId]: [...(prev[threadId] || []), optimisticMsg],
      }));
    } else {
      setPendingByThread((prev) => ({
        ...prev,
        [threadId]: [...(prev[threadId] || []), optimisticMsg],
      }));
    }

    if (!presetText) setDraft('');
    setReplyingTo(null);

    try {
      const ok = await sendSupportMessage(textToSend, {
        threadId: viewerRole === 'admin' ? threadId : undefined,
        messageId: optimisticId,
        subject: viewerRole === 'user' && !thread?.subject ? selectedTopic : undefined,
        replyTo: replyPayload,
      });

      if (!ok) {
        if (!firebaseUser || isDemoMode) {
          setDemoMessagesByThread((prev) => ({
            ...prev,
            [threadId]: (prev[threadId] || []).filter((m) => m.id !== optimisticId),
          }));
        } else {
          setPendingByThread((prev) => ({
            ...prev,
            [threadId]: (prev[threadId] || []).filter((m) => m.id !== optimisticId),
          }));
        }
        if (!presetText) setDraft(textToSend);
        setSendError('Message could not be sent. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (msg: SupportMessage) => {
    const clean = editingText.trim();
    if (!clean || savingEdit) return;
    if (clean === msg.text.trim()) {
      setEditingMsgId(null);
      setEditingText('');
      return;
    }

    setSavingEdit(true);
    const isLatest = renderedMessages[renderedMessages.length - 1]?.id === msg.id;
    try {
      const ok = await editSupportMessage(threadId, msg.id, clean, isLatest);
      if (ok) {
        const nowIso = new Date().toISOString();
        if (!firebaseUser || isDemoMode) {
          setDemoMessagesByThread((prev) => ({
            ...prev,
            [threadId]: (prev[threadId] || []).map((m) =>
              m.id === msg.id ? { ...m, text: clean, editedAt: nowIso, updatedAt: nowIso } : m
            ),
          }));
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id ? { ...m, text: clean, editedAt: nowIso, updatedAt: nowIso } : m
            )
          );
        }
        setEditingMsgId(null);
        setEditingText('');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (msg: SupportMessage) => {
    if (deletingMsgId) return;
    setDeletingMsgId(msg.id);
    const remaining = renderedMessages.filter((m) => m.id !== msg.id);
    const wasLatest = renderedMessages[renderedMessages.length - 1]?.id === msg.id;
    const prevLatest = remaining[remaining.length - 1];
    const fallbackLatest = prevLatest
      ? { text: prevLatest.text, senderUid: prevLatest.senderUid, senderRole: prevLatest.senderRole }
      : null;

    try {
      const ok = await deleteSupportMessage(threadId, msg.id, fallbackLatest, wasLatest);
      if (ok) {
        if (!firebaseUser || isDemoMode) {
          setDemoMessagesByThread((prev) => ({
            ...prev,
            [threadId]: (prev[threadId] || []).filter((m) => m.id !== msg.id),
          }));
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        }
        setConfirmDeleteId(null);
        if (replyingTo?.id === msg.id) setReplyingTo(null);
      }
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleToggleStatus = async () => {
    if (!thread || statusBusy) return;
    setStatusBusy(true);
    try {
      await updateSupportThreadStatus(threadId, thread.status === 'resolved' ? 'open' : 'resolved');
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className={`bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col ${className}`}>
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#2457D6]/10 text-[#2457D6] flex items-center justify-center shrink-0">
            {viewerRole === 'admin' ? (
              <span className="text-xs font-extrabold uppercase">
                {(thread?.userName || 'YP').slice(0, 2)}
              </span>
            ) : (
              <Headphones className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-[#172C35] truncate">
                {viewerRole === 'admin' ? thread?.userName || 'YardPlug User' : 'YardPlug Admin Support'}
              </p>
              {viewerRole === 'user' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#2457D6]/10 text-[#2457D6] px-2 py-0.5 text-[11px] font-semibold">
                  <ShieldCheck className="w-3 h-3" /> Official Team
                </span>
              ) : (
                thread?.storeName && (
                  <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[11px] font-semibold">
                    {thread.storeName}
                  </span>
                )
              )}
              {thread && (
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                    thread.status === 'resolved'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {thread.status === 'resolved' ? 'Resolved' : 'Open'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {viewerRole === 'admin'
                ? [
                    thread?.userEmail,
                    thread?.vendorStatus && thread.vendorStatus !== 'none'
                      ? `Vendor: ${thread.vendorStatus.replace(/_/g, ' ')}`
                      : 'Buyer account',
                    thread?.subject ? `Topic: ${thread.subject}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : thread?.subject
                  ? `Topic: ${thread.subject} · Real-time admin chat`
                  : 'Direct live chat with YardPlug Admin'}
            </p>
          </div>
        </div>

        {thread && viewerRole === 'admin' && (
          <button
            type="button"
            disabled={statusBusy}
            onClick={() => void handleToggleStatus()}
            className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              thread.status === 'resolved'
                ? 'border-slate-200 bg-white text-[#172C35] hover:bg-slate-50'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            {thread.status === 'resolved' ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" /> Reopen ticket
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" /> Mark resolved
              </>
            )}
          </button>
        )}
      </div>

      {/* Topic Selector for User before first message */}
      {viewerRole === 'user' && !thread?.subject && renderedMessages.length === 0 && (
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Topic:</span>
          {TOPIC_OPTIONS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => setSelectedTopic(topic)}
              className={`min-h-[28px] px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                selectedTopic === topic
                  ? 'bg-[#172C35] text-white border-[#172C35]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {topic}
            </button>
          ))}
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 min-h-[260px] max-h-[430px] overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#F5F7FA]/60">
        {loadError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {loadError}
          </div>
        )}

        {loading && renderedMessages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading support conversation…</div>
        ) : renderedMessages.length === 0 ? (
          <div className="py-8 px-3 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 text-[#2457D6] mx-auto flex items-center justify-center">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-bold text-[#172C35]">{emptyHeadline}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{emptyDescription}</p>
            </div>
            {viewerRole === 'user' && (
              <div className="pt-2 flex flex-wrap justify-center gap-2">
                {[
                  'Hi Admin, I need help with my store approval.',
                  'Hi Admin, I have a question about Flutterwave payment.',
                  'Hi Admin, I need help with an order.',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(undefined, prompt)}
                    className="min-h-[34px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-[#172C35] hover:border-[#2457D6] hover:text-[#2457D6] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          renderedMessages.map((msg) => {
            const mine = isMine(msg);
            const editable = canModifyMessage(msg);
            const isEditing = editingMsgId === msg.id;
            const isConfirmingDelete = confirmDeleteId === msg.id;
            const isHighlighted = highlightedMsgId === msg.id;
            const activeSwipeOffset = swipeState?.id === msg.id ? swipeState.offset : 0;

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  messageRowRefs.current[msg.id] = el;
                }}
                className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div
                  onTouchStart={(e) => handleTouchStart(msg, mine, e)}
                  onTouchMove={(e) => handleTouchMove(msg, e)}
                  onTouchEnd={() => handleTouchEnd(msg.id)}
                  onTouchCancel={() => handleTouchEnd(msg.id)}
                  style={{
                    transform: activeSwipeOffset ? `translateX(${activeSwipeOffset}px)` : undefined,
                  }}
                  className={`relative max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm transition-transform duration-150 ${
                    mine
                      ? 'bg-[#2457D6] text-white rounded-br-md'
                      : 'bg-white border border-slate-200 text-[#172C35] rounded-bl-md'
                  } ${isHighlighted ? 'ring-2 ring-[#B8E34A]' : ''}`}
                >
                  {/* Sender Label when from the other side */}
                  {!mine && (
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[11px] font-bold text-[#2457D6]">
                        {msg.senderRole === 'admin' ? 'YardPlug Admin' : msg.senderName}
                      </span>
                      {msg.senderRole === 'admin' && (
                        <ShieldCheck className="w-3 h-3 text-[#2457D6]" />
                      )}
                    </div>
                  )}

                  {/* Quoted Reply Snippet */}
                  {msg.replyToText && (
                    <button
                      type="button"
                      onClick={() => msg.replyToId && scrollToMessage(msg.replyToId)}
                      className={`w-full text-left mb-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors ${
                        mine
                          ? 'bg-white/15 text-white/95 hover:bg-white/20'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      <p className="font-bold text-[10px] opacity-90 truncate">
                        {msg.replyToSenderName || 'Reply'}
                      </p>
                      <p className="truncate opacity-85">{msg.replyToText}</p>
                    </button>
                  )}

                  {/* Message Body or Inline Edit */}
                  {isEditing ? (
                    <div className="space-y-2 min-w-[200px]">
                      <input
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSaveEdit(msg);
                          } else if (e.key === 'Escape') {
                            setEditingMsgId(null);
                            setEditingText('');
                          }
                        }}
                        maxLength={1000}
                        autoFocus
                        className="w-full min-h-[36px] px-2.5 rounded-lg bg-white text-[#172C35] text-xs border border-slate-200 focus:outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(null);
                            setEditingText('');
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/20 text-white hover:bg-white/30"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit || !editingText.trim()}
                          onClick={() => void handleSaveEdit(msg)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#B8E34A] text-[#172C35] inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                  )}

                  {/* Footer metadata & hover/tap actions */}
                  <div
                    className={`mt-1 flex items-center justify-between gap-3 text-[10px] ${
                      mine ? 'text-white/75' : 'text-slate-400'
                    }`}
                  >
                    <span>
                      {formatRelativeTime(msg.createdAt)}
                      {msg.editedAt ? ' · edited' : ''}
                    </span>
                    {!isEditing && (
                      <div className="flex items-center gap-1.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleSelectReply(msg)}
                          aria-label="Reply to message"
                          className={`p-1 rounded hover:bg-black/10 ${
                            mine ? 'text-white' : 'text-slate-500'
                          }`}
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                        {editable && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(msg.id);
                                setEditingText(msg.text);
                                setConfirmDeleteId(null);
                              }}
                              aria-label="Edit message"
                              className={`p-1 rounded hover:bg-black/10 ${
                                mine ? 'text-white' : 'text-slate-500'
                              }`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : msg.id)}
                              aria-label="Delete message"
                              className={`p-1 rounded hover:bg-black/10 ${
                                mine ? 'text-white' : 'text-rose-600'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Inline Delete Confirm */}
                  {isConfirmingDelete && (
                    <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between gap-2 text-[11px]">
                      <span>Delete message?</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deletingMsgId === msg.id}
                          onClick={() => void handleConfirmDelete(msg)}
                          className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-700 font-semibold disabled:opacity-50"
                        >
                          {deletingMsgId === msg.id ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer Footer */}
      <div className="bg-white border-t border-slate-200 p-3 sm:p-4 space-y-2">
        {sendError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            {sendError}
          </p>
        )}

        {replyingTo && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs">
            <div className="min-w-0">
              <p className="font-bold text-[#2457D6] truncate">
                Replying to {replyingTo.senderRole === 'admin' ? 'YardPlug Admin' : replyingTo.senderName}
              </p>
              <p className="text-slate-600 truncate">{replyingTo.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              aria-label="Cancel reply"
              className="p-1 text-slate-500 hover:text-[#172C35] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-2">
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            placeholder={
              viewerRole === 'admin'
                ? `Reply to ${thread?.userName || 'user'}…`
                : 'Message YardPlug Admin support…'
            }
            className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Sending…' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
