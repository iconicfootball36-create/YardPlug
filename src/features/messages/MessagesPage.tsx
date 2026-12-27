import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ArrowLeft, MessageSquare, Send } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import { AuthCheckingState } from '../../components/AuthCheckingState';
import { DualPresenceBar, PresenceBadge, PresenceDot } from '../../components/PresenceBadge';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { usePresenceMap } from '../../hooks/usePresence';
import { db } from '../../lib/firebase';
import { ChatMessage, Conversation } from '../../types/marketplace';
import { createSafeId } from '../../utils/format';
import { formatRelativeTime, toIsoString } from '../../utils/time';

export const MessagesPage: React.FC = () => {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const {
    authReady,
    profile,
    firebaseUser,
    isDemoMode,
    stores,
    conversations,
    conversationsLoading,
    sendMessage,
    markConversationRead,
  } = useMarketplace();

  const verifiedStoreIds = useMemo(
    () => new Set(stores.filter((s) => s.verified).map((s) => s.id)),
    [stores]
  );

  const [fallbackConv, setFallbackConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingByConv, setPendingByConv] = useState<Record<string, ChatMessage[]>>({});
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [localDemoMessages, setLocalDemoMessages] = useState<Record<string, ChatMessage[]>>({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const currentUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';

  const convFromList = conversations.find((c) => c.id === conversationId) ?? null;
  const activeConv =
    convFromList ??
    (fallbackConv && fallbackConv.id === conversationId ? fallbackConv : null);

  const activeConvUnread =
    activeConv && currentUid
      ? currentUid === activeConv.buyerUid
        ? activeConv.buyerUnreadCount
        : activeConv.vendorUnreadCount
      : 0;

  const presenceTargetUids = useMemo(() => {
    const ids: Array<string | undefined> = [];
    if (activeConv) {
      ids.push(activeConv.buyerUid, activeConv.vendorUid);
    }
    conversations.slice(0, 15).forEach((c) => {
      ids.push(c.buyerUid, c.vendorUid);
    });
    return ids;
  }, [activeConv, conversations]);

  const { presenceMap, nowMs } = usePresenceMap(presenceTargetUids);

  // Fallback listener for direct /messages/:conversationId refresh or >60 conversations
  useEffect(() => {
    setFallbackConv(null);
    if (!conversationId || !firebaseUser || isDemoMode || convFromList) return;
    const unsub = onSnapshot(
      doc(db, 'conversations', conversationId),
      (snap) => {
        if (!snap.exists()) {
          setFallbackConv(null);
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        setFallbackConv({
          id: snap.id,
          buyerUid: String(data.buyerUid || ''),
          buyerName: String(data.buyerName || 'Buyer'),
          vendorUid: String(data.vendorUid || ''),
          storeId: String(data.storeId || ''),
          storeName: String(data.storeName || 'Store'),
          listingTitle: data.listingTitle ? String(data.listingTitle) : undefined,
          listingUrl: data.listingUrl ? String(data.listingUrl) : undefined,
          lastMessageText: data.lastMessageText ? String(data.lastMessageText) : undefined,
          lastSenderUid: data.lastSenderUid ? String(data.lastSenderUid) : undefined,
          buyerUnreadCount: Math.max(0, Math.trunc(Number(data.buyerUnreadCount || 0))),
          vendorUnreadCount: Math.max(0, Math.trunc(Number(data.vendorUnreadCount || 0))),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        });
      },
      (err) => {
        console.warn('Direct conversation listener error:', err);
      }
    );
    return unsub;
  }, [convFromList, conversationId, firebaseUser, isDemoMode]);

  useEffect(() => {
    if (!conversationId || !currentUid || activeConvUnread <= 0) return;
    void markConversationRead(conversationId);
  }, [activeConvUnread, conversationId, currentUid, markConversationRead]);

  useEffect(() => {
    setMessagesError(null);
    setSendError(null);
    if (!conversationId) {
      setMessages([]);
      return;
    }
    if (!firebaseUser || isDemoMode) {
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'conversations', conversationId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(100)
      ),
      (snap) => {
        setMessagesError(null);
        const docsNewestFirst = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            senderUid: String(data.senderUid || ''),
            senderName: String(data.senderName || 'User'),
            text: String(data.text || ''),
            createdAt: toIsoString(data.createdAt),
            hasPendingTimestamp: !data.createdAt,
          };
        });
        // Reverse confirmed docs so oldest is top and newest is bottom; keep pending serverTimestamps at bottom
        const confirmed = docsNewestFirst.filter((m) => !m.hasPendingTimestamp).reverse();
        const unresolved = docsNewestFirst.filter((m) => m.hasPendingTimestamp).reverse();
        const ordered: ChatMessage[] = [...confirmed, ...unresolved].map(
          ({ hasPendingTimestamp: _ignored, ...rest }) => rest
        );
        const confirmedIds = new Set(ordered.map((m) => m.id));
        setMessages(ordered);
        setPendingByConv((prev) => {
          const existing = prev[conversationId];
          if (!existing || existing.length === 0) return prev;
          const remaining = existing.filter((p) => !confirmedIds.has(p.id));
          if (remaining.length === existing.length) return prev;
          return { ...prev, [conversationId]: remaining };
        });
      },
      (err) => {
        console.warn('Messages listener error:', err);
        setMessagesError('Could not load messages for this conversation. Try refreshing the page.');
      }
    );
    return unsub;
  }, [conversationId, firebaseUser, isDemoMode]);

  useEffect(() => {
    if (!conversationId) return;
    if (!firebaseUser || isDemoMode) {
      setMessages(localDemoMessages[conversationId] ?? []);
    }
  }, [conversationId, firebaseUser, isDemoMode, localDemoMessages]);

  const renderedMessages = useMemo(() => {
    if (!conversationId) return messages;
    const pending = pendingByConv[conversationId] || [];
    if (pending.length === 0) return messages;
    const seen = new Set(messages.map((m) => m.id));
    const extra = pending.filter((p) => !seen.has(p.id));
    return extra.length > 0 ? [...messages, ...extra] : messages;
  }, [conversationId, messages, pendingByConv]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [renderedMessages.length]);

  if (!authReady) {
    return <AuthCheckingState />;
  }

  if (!profile) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F5F7FA] text-[#2457D6] mx-auto flex items-center justify-center">
            <MessageSquare className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-[#172C35]">Buyer &amp; Seller Messages</h1>
          <p className="text-sm text-slate-600">
            Sign in to chat with sellers and service providers directly about availability, pricing, and delivery.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full min-h-[46px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
          >
            Sign in
          </button>
        </div>
      </div>
    );
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !draft.trim() || sending) return;
    const text = draft.trim();
    const convId = activeConv.id;
    const msgId = createSafeId('msg');
    const pendingMsg: ChatMessage = {
      id: msgId,
      senderUid: currentUid,
      senderName: profile.displayName || 'User',
      text,
      createdAt: new Date().toISOString(),
    };

    setSendError(null);
    setDraft('');
    setSending(true);

    if (firebaseUser && !isDemoMode) {
      setPendingByConv((prev) => ({
        ...prev,
        [convId]: [...(prev[convId] || []), pendingMsg],
      }));
    }

    try {
      const ok = await sendMessage(convId, text, { messageId: msgId });
      if (ok) {
        if (!firebaseUser || isDemoMode) {
          setLocalDemoMessages((prev) => ({
            ...prev,
            [convId]: [...(prev[convId] || []), pendingMsg],
          }));
        }
      } else {
        setPendingByConv((prev) => ({
          ...prev,
          [convId]: (prev[convId] || []).filter((m) => m.id !== msgId),
        }));
        setDraft((prevDraft) => (prevDraft.trim() ? prevDraft : text));
        setSendError('Could not send your message. Please check your connection and try again.');
      }
    } finally {
      setSending(false);
    }
  };

  const pendingIds = new Set((conversationId ? pendingByConv[conversationId] : undefined)?.map((p) => p.id) || []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8">
      <div className="mb-4">
        <h1 className="text-2xl font-extrabold text-[#172C35]">Messages</h1>
        <p className="text-sm text-slate-600">Direct conversations with YardPlug stores and service providers.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-[320px_1fr] min-h-[520px]">
        {/* Inbox Sidebar */}
        <div className={`${activeConv || (conversationId && conversationsLoading) ? 'hidden md:flex' : 'flex'} flex-col border-r border-slate-200`}>
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold uppercase tracking-wide text-slate-500">
            Conversations ({conversations.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {conversationsLoading && conversations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading conversations...</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No conversations yet. Open any product or service and tap <strong>Message seller</strong>.
              </div>
            ) : (
              conversations.map((c) => {
                const isBuyer = currentUid === c.buyerUid;
                const otherUid = isBuyer ? c.vendorUid : c.buyerUid;
                const otherPresence = presenceMap[otherUid];
                const unread = isBuyer ? c.buyerUnreadCount : c.vendorUnreadCount;
                const title = isBuyer ? c.storeName : c.buyerName;
                const selected = c.id === activeConv?.id;
                return (
                  <Link
                    key={c.id}
                    to={`/messages/${c.id}`}
                    className={`block px-4 py-3.5 transition-colors ${
                      selected ? 'bg-[#2457D6]/10' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-sm truncate inline-flex items-center gap-1.5 min-w-0 ${unread > 0 ? 'font-bold text-[#172C35]' : 'font-semibold text-[#172C35]'}`}>
                        <PresenceDot presence={otherPresence} nowMs={nowMs} />
                        <span className="truncate">{title}</span>
                        {isBuyer && verifiedStoreIds.has(c.storeId) && <VerifiedBlueTick size="sm" />}
                      </p>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {formatRelativeTime(c.updatedAt)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <PresenceBadge presence={otherPresence} prefix={isBuyer ? 'Seller' : 'Buyer'} nowMs={nowMs} compact />
                      {c.listingTitle && (
                        <p className="text-[11px] font-medium text-[#2457D6] truncate">{c.listingTitle}</p>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 truncate">
                        {c.lastMessageText || 'Start the conversation'}
                      </p>
                      {unread > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#2457D6] text-white text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {unread}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Thread View */}
        <div className={`${activeConv || (conversationId && conversationsLoading) ? 'flex' : 'hidden md:flex'} flex-col min-h-[480px]`}>
          {!activeConv ? (
            conversationId && conversationsLoading ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <MessageSquare className="w-8 h-8 mb-2 text-slate-300 animate-pulse" />
                <p className="text-sm font-semibold text-[#172C35]">Loading conversation...</p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <MessageSquare className="w-8 h-8 mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-[#172C35]">Select a conversation</p>
                <p className="text-xs mt-1">Messages sync in real time with unread tracking.</p>
              </div>
            )
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3">
                <Link
                  to="/messages"
                  aria-label="Back to inbox"
                  className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center text-[#172C35] hover:bg-slate-100"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {currentUid === activeConv.buyerUid ? (
                      <Link
                        to={`/stores/${activeConv.storeId}`}
                        className="text-sm font-extrabold text-[#172C35] hover:text-[#2457D6] truncate inline-flex items-center gap-1.5"
                      >
                        {activeConv.storeName}
                        {verifiedStoreIds.has(activeConv.storeId) && (
                          <VerifiedBlueTick showLabel size="sm" />
                        )}
                      </Link>
                    ) : (
                      <p className="text-sm font-bold text-[#172C35] truncate">{activeConv.buyerName}</p>
                    )}
                  </div>
                  <DualPresenceBar
                    sellerPresence={presenceMap[activeConv.vendorUid]}
                    buyerPresence={presenceMap[activeConv.buyerUid]}
                    nowMs={nowMs}
                    className="mt-0.5"
                  />
                  {activeConv.listingTitle && (
                    <Link
                      to={activeConv.listingUrl || '/explore'}
                      className="text-xs font-medium text-[#2457D6] hover:underline truncate block mt-0.5"
                    >
                      Re: {activeConv.listingTitle}
                    </Link>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F5F7FA]/60">
                {messagesError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {messagesError}
                  </div>
                )}
                {sendError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {sendError}
                  </div>
                )}
                {renderedMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Say hello to confirm stock, delivery time, or appointment details.
                  </p>
                ) : (
                  renderedMessages.map((m) => {
                    const mine = m.senderUid === currentUid;
                    const isPending = pendingIds.has(m.id) && !messages.some((fm) => fm.id === m.id);
                    return (
                      <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            mine
                              ? 'bg-[#2457D6] text-white rounded-br-md'
                              : 'bg-white border border-slate-200 text-[#172C35] rounded-bl-md'
                          } ${isPending ? 'opacity-80' : ''}`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          <p className={`mt-1 text-[10px] ${mine ? 'text-white/75' : 'text-slate-400'}`}>
                            {isPending ? 'Sending...' : formatRelativeTime(m.createdAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white flex items-center gap-2">
                <input
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (sendError) setSendError(null);
                  }}
                  placeholder="Write a message..."
                  maxLength={1000}
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="Send message"
                  className="w-11 h-11 rounded-xl bg-[#2457D6] text-white flex items-center justify-center hover:bg-[#1B46B3] disabled:opacity-50 shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
