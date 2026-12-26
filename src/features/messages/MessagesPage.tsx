import React, { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ArrowLeft, MessageSquare, Send } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import { AuthCheckingState } from '../../components/AuthCheckingState';
import { db } from '../../lib/firebase';
import { ChatMessage } from '../../types/marketplace';
import { formatRelativeTime, toIsoString } from '../../utils/time';

export const MessagesPage: React.FC = () => {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const {
    authReady,
    profile,
    firebaseUser,
    isDemoMode,
    conversations,
    sendMessage,
    markConversationRead,
  } = useMarketplace();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [localDemoMessages, setLocalDemoMessages] = useState<Record<string, ChatMessage[]>>({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeConv = conversations.find((c) => c.id === conversationId) ?? null;

  useEffect(() => {
    if (!conversationId || !profile) return;
    void markConversationRead(conversationId);
  }, [conversationId, markConversationRead, profile]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    if (!firebaseUser || isDemoMode) {
      setMessages(localDemoMessages[conversationId] || []);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'conversations', conversationId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(100)
      ),
      (snap) => {
        setMessages(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              senderUid: String(data.senderUid || ''),
              senderName: String(data.senderName || 'User'),
              text: String(data.text || ''),
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      () => {
        setMessages(localDemoMessages[conversationId] || []);
      }
    );
    return unsub;
  }, [conversationId, firebaseUser, isDemoMode, localDemoMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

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
    setDraft('');
    setSending(true);
    try {
      await sendMessage(activeConv.id, text);
      if (!firebaseUser || isDemoMode) {
        const localMsg: ChatMessage = {
          id: `local_${Date.now()}`,
          senderUid: profile.uid,
          senderName: profile.displayName,
          text,
          createdAt: new Date().toISOString(),
        };
        setLocalDemoMessages((prev) => ({
          ...prev,
          [activeConv.id]: [...(prev[activeConv.id] || []), localMsg],
        }));
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8">
      <div className="mb-4">
        <h1 className="text-2xl font-extrabold text-[#172C35]">Messages</h1>
        <p className="text-sm text-slate-600">Direct conversations with YardPlug stores and service providers.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-[320px_1fr] min-h-[520px]">
        {/* Inbox Sidebar */}
        <div className={`${activeConv ? 'hidden md:flex' : 'flex'} flex-col border-r border-slate-200`}>
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold uppercase tracking-wide text-slate-500">
            Conversations ({conversations.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {conversations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No conversations yet. Open any product or service and tap <strong>Message seller</strong>.
              </div>
            ) : (
              conversations.map((c) => {
                const isBuyer = profile.uid === c.buyerUid;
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
                      <p className={`text-sm truncate ${unread > 0 ? 'font-bold text-[#172C35]' : 'font-semibold text-[#172C35]'}`}>
                        {title}
                      </p>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {formatRelativeTime(c.updatedAt)}
                      </span>
                    </div>
                    {c.listingTitle && (
                      <p className="text-[11px] font-medium text-[#2457D6] truncate mt-0.5">{c.listingTitle}</p>
                    )}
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
        <div className={`${activeConv ? 'flex' : 'hidden md:flex'} flex-col min-h-[480px]`}>
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
              <MessageSquare className="w-8 h-8 mb-2 text-slate-300" />
              <p className="text-sm font-semibold text-[#172C35]">Select a conversation</p>
              <p className="text-xs mt-1">Messages sync in real time with unread tracking.</p>
            </div>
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
                  <p className="text-sm font-bold text-[#172C35] truncate">
                    {profile.uid === activeConv.buyerUid ? activeConv.storeName : activeConv.buyerName}
                  </p>
                  {activeConv.listingTitle && (
                    <Link
                      to={activeConv.listingUrl || '/explore'}
                      className="text-xs font-medium text-[#2457D6] hover:underline truncate block"
                    >
                      Re: {activeConv.listingTitle}
                    </Link>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F5F7FA]/60">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Say hello to confirm stock, delivery time, or appointment details.
                  </p>
                ) : (
                  messages.map((m) => {
                    const mine = m.senderUid === profile.uid;
                    return (
                      <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            mine
                              ? 'bg-[#2457D6] text-white rounded-br-md'
                              : 'bg-white border border-slate-200 text-[#172C35] rounded-bl-md'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          <p className={`mt-1 text-[10px] ${mine ? 'text-white/75' : 'text-slate-400'}`}>
                            {formatRelativeTime(m.createdAt)}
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
                  onChange={(e) => setDraft(e.target.value)}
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
