import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, Flag, Send } from 'lucide-react';
import { api, type ChatMessage, type ConversationSummary } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatVnd } from '../../lib/format';
import { ReportModal } from '../../components/ReportModal';
import { StudentRoleNotice } from '../../components/StudentRoleGuard';

const PAGE_LIMIT = 25;
const BOTTOM_THRESHOLD_PX = 64;

type PendingScrollAction =
  | { type: 'snap-bottom' }
  | { type: 'smooth-bottom' }
  | { type: 'preserve-anchor'; prevScrollHeight: number; prevScrollTop: number }
  | null;

function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return existing;
  const byId = new Map<string, ChatMessage>();
  for (const m of existing) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);

  return Array.from(byId.values()).sort((a, b) => {
    const seqDiff = (a.seq ?? 0) - (b.seq ?? 0);
    if (seqDiff !== 0) return seqDiff;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function isNearBottom(el: HTMLDivElement | null): boolean {
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD_PX;
}

export function MessagesPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const { user, loading: authLoading, refreshUnreadMessages } = useAuth();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeConv, setActiveConv] = useState<{
    id: string;
    listingId: string;
    listingTitle: string;
    listingType: 'sell' | 'giveaway' | 'wanted';
    listingPrice: number | null;
    listingPickupArea: string;
    counterpartName: string;
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNewBelow, setHasNewBelow] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);

  const messagesElRef = useRef<HTMLDivElement>(null);
  const activeConvIdRef = useRef<string | undefined>(conversationId);
  const loadingOlderRef = useRef(false);
  const hasMoreRef = useRef(false);
  const nextCursorRef = useRef<string | null>(null);
  const latestSeqRef = useRef<number>(0);
  const scrollActionRef = useRef<PendingScrollAction>(null);

  activeConvIdRef.current = conversationId;
  hasMoreRef.current = hasMoreHistory;
  nextCursorRef.current = nextCursor;
  latestSeqRef.current = messages.reduce((max, m) => Math.max(max, m.seq ?? 0), 0);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate(
        `/login?redirect=${encodeURIComponent(conversationId ? `/messages/${conversationId}` : '/messages')}`,
        { replace: true }
      );
    }
  }, [authLoading, user, navigate, conversationId]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.getConversations();
      setConversations(res.conversations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách hội thoại.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadInitialMessages = useCallback(
    async (id: string) => {
      setLoadingMessages(true);
      setHasNewBelow(false);
      setHasMoreHistory(false);
      setNextCursor(null);
      try {
        const res = await api.getMessages(id, { limit: PAGE_LIMIT, markRead: true });
        if (activeConvIdRef.current !== id) return;
        setActiveConv(res.conversation);
        setMessages(res.messages);
        setHasMoreHistory(Boolean(res.hasMore));
        setNextCursor(res.nextCursor);
        scrollActionRef.current = { type: 'snap-bottom' };
        setError(null);
        void loadConversations();
        void refreshUnreadMessages();
      } catch (err) {
        if (activeConvIdRef.current !== id) return;
        setError(err instanceof Error ? err.message : 'Không thể tải cuộc trò chuyện.');
        setActiveConv(null);
        setMessages([]);
      } finally {
        if (activeConvIdRef.current === id) {
          setLoadingMessages(false);
        }
      }
    },
    [loadConversations, refreshUnreadMessages]
  );

  const pollNewMessages = useCallback(
    async (id: string) => {
      const el = messagesElRef.current;
      const atBottom = isNearBottom(el);
      const afterSeq = latestSeqRef.current;

      try {
        const res = await api.getMessages(id, {
          ...(afterSeq > 0 ? { after: afterSeq, limit: 50 } : { limit: PAGE_LIMIT }),
          markRead: atBottom,
        });
        if (activeConvIdRef.current !== id) return;
        setActiveConv(res.conversation);

        if (res.messages.length > 0) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const genuinelyNew = res.messages.filter((m) => !existingIds.has(m.id));
            if (genuinelyNew.length === 0) return prev;

            const currentlyAtBottom = isNearBottom(messagesElRef.current);
            if (currentlyAtBottom) {
              scrollActionRef.current = { type: 'smooth-bottom' };
              setHasNewBelow(false);
            } else {
              scrollActionRef.current = null;
              if (genuinelyNew.some((m) => !m.isMine)) {
                setHasNewBelow(true);
              }
            }
            return mergeMessages(prev, res.messages);
          });
          if (atBottom) {
            void refreshUnreadMessages();
          }
          void loadConversations();
        }
      } catch {
        // Bỏ qua lỗi poll tạm thời
      }
    },
    [refreshUnreadMessages]
  );

  const loadOlderMessages = useCallback(async (id: string) => {
    const cursor = nextCursorRef.current;
    const el = messagesElRef.current;
    if (!cursor || !hasMoreRef.current || loadingOlderRef.current || !el) return;

    loadingOlderRef.current = true;
    setLoadingOlder(true);

    try {
      const res = await api.getMessages(id, {
        before: cursor,
        limit: PAGE_LIMIT,
        markRead: false,
      });
      if (activeConvIdRef.current !== id) return;

      const currentEl = messagesElRef.current;
      if (currentEl) {
        scrollActionRef.current = {
          type: 'preserve-anchor',
          prevScrollHeight: currentEl.scrollHeight,
          prevScrollTop: currentEl.scrollTop,
        };
      }

      setMessages((prev) => mergeMessages(res.messages, prev));
      setHasMoreHistory(Boolean(res.hasMore));
      setNextCursor(res.nextCursor);
    } catch (err) {
      if (activeConvIdRef.current === id) {
        setError(err instanceof Error ? err.message : 'Không thể tải thêm tin nhắn cũ.');
      }
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'student') {
      void loadConversations();
      const listTimer = window.setInterval(() => {
        void loadConversations();
      }, 4000);
      return () => window.clearInterval(listTimer);
    }
    if (user) {
      setLoadingList(false);
    }
    return undefined;
  }, [user, loadConversations]);

  useEffect(() => {
    if (!user || user.role !== 'student' || !conversationId) {
      setActiveConv(null);
      setMessages([]);
      setHasMoreHistory(false);
      setNextCursor(null);
      setHasNewBelow(false);
      return;
    }

    void loadInitialMessages(conversationId);

    const msgTimer = window.setInterval(() => {
      void pollNewMessages(conversationId);
    }, 4000);

    return () => window.clearInterval(msgTimer);
  }, [user, conversationId, loadInitialMessages, pollNewMessages]);

  useLayoutEffect(() => {
    const action = scrollActionRef.current;
    const el = messagesElRef.current;
    if (!action || !el) return;
    scrollActionRef.current = null;

    if (action.type === 'snap-bottom') {
      el.scrollTop = el.scrollHeight;
    } else if (action.type === 'smooth-bottom') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else if (action.type === 'preserve-anchor') {
      const heightDiff = el.scrollHeight - action.prevScrollHeight;
      el.scrollTop = Math.max(0, action.prevScrollTop + heightDiff);
    }
  }, [messages]);

  function handleMessagesScroll() {
    const el = messagesElRef.current;
    if (!el || !conversationId) return;

    if (el.scrollTop <= 36 && hasMoreRef.current && !loadingOlderRef.current && nextCursorRef.current) {
      void loadOlderMessages(conversationId);
    }

    if (isNearBottom(el) && hasNewBelow) {
      setHasNewBelow(false);
      void api
        .markConversationRead(conversationId)
        .then(() => {
          void loadConversations();
          void refreshUnreadMessages();
        })
        .catch(() => undefined);
    }
  }

  function handleJumpToLatest() {
    const el = messagesElRef.current;
    setHasNewBelow(false);
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
    if (conversationId) {
      void api
        .markConversationRead(conversationId)
        .then(() => {
          void loadConversations();
          void refreshUnreadMessages();
        })
        .catch(() => undefined);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!conversationId || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await api.sendMessage(conversationId, draft.trim());
      scrollActionRef.current = { type: 'snap-bottom' };
      setHasNewBelow(false);
      setMessages((prev) => mergeMessages(prev, [res.message]));
      setDraft('');
      void loadConversations();
      void refreshUnreadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gửi tin nhắn thất bại.');
    } finally {
      setSending(false);
    }
  }

  if (authLoading || loadingList) {
    return <div className="empty-state">Đang tải hộp thư tin nhắn...</div>;
  }
  if (user && user.role !== 'student') {
    return <StudentRoleNotice user={user} />;
  }

  return (
    <div>
      <h1 className="page-heading">Tin nhắn</h1>
      <p className="page-sub">
        Trao đổi trực tiếp tình trạng đồ và hẹn điểm giao nhận quanh khu vực trường/KTX.
      </p>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="chat-layout">
        <div className="card chat-sidebar-card">
          <h2 style={{ margin: '0 0 0.65rem', fontSize: '1rem', color: '#123a6d' }}>
            Hội thoại ({conversations.length})
          </h2>
          {conversations.length === 0 ? (
            <div className="form-hint">
              Chưa có cuộc trò chuyện nào. Bạn có thể bấm "Nhắn tin" trên bất kỳ bài đăng công khai
              nào.
            </div>
          ) : (
            <div className="chat-list-scroll">
              {conversations.map((conv) => {
                const isActive = conv.id === conversationId;
                const isUnread = conv.hasUnread && !isActive;
                return (
                  <Link
                    key={conv.id}
                    to={`/messages/${conv.id}`}
                    className={`chat-list-item${isActive ? ' active' : ''}${isUnread ? ' unread' : ''}`}
                  >
                    <div className="row-between" style={{ gap: '0.5rem', alignItems: 'center' }}>
                      <div
                        style={{
                          fontWeight: isUnread ? 800 : 700,
                          fontSize: '0.94rem',
                          color: isUnread ? '#123a6d' : 'inherit',
                        }}
                      >
                        {conv.counterpartName}
                      </div>
                      {isUnread && (
                        <span
                          className="chat-unread-badge"
                          aria-label={`${conv.unreadCount} tin chưa đọc`}
                        >
                          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.84rem', color: '#1b4f91', fontWeight: 600 }}>
                      {conv.listingTitle}
                    </div>
                    <div
                      className="form-hint"
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginTop: 3,
                        fontWeight: isUnread ? 600 : 400,
                        color: isUnread ? '#182433' : undefined,
                      }}
                    >
                      {conv.lastMessage || 'Bắt đầu cuộc trò chuyện...'}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="card chat-thread-card">
          {!conversationId ? (
            <div className="empty-state" style={{ border: 'none', margin: 'auto' }}>
              Chọn một cuộc trò chuyện ở danh sách bên cạnh để xem và gửi tin nhắn.
            </div>
          ) : loadingMessages ? (
            <div className="empty-state" style={{ border: 'none', margin: 'auto' }}>
              Đang tải tin nhắn...
            </div>
          ) : !activeConv ? (
            <div className="empty-state" style={{ border: 'none', margin: 'auto' }}>
              Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.
            </div>
          ) : (
            <>
              <div
                className="row-between"
                style={{
                  flexShrink: 0,
                  paddingBottom: '0.7rem',
                  marginBottom: '0.7rem',
                  borderBottom: '1px solid #ede5d4',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>
                    {activeConv.counterpartName}
                  </div>
                  <div className="form-hint">
                    Bài đăng:{' '}
                    <Link to={`/listings/${activeConv.listingId}`}>{activeConv.listingTitle}</Link>
                    {activeConv.listingType === 'sell'
                      ? ` (${formatVnd(activeConv.listingPrice)})`
                      : activeConv.listingType === 'giveaway'
                        ? ' (0đ)'
                        : ''}
                    {' • '}
                    {activeConv.listingPickupArea}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowReportModal(true)}
                >
                  <Flag size={14} />
                  Báo vấn đề
                </button>
              </div>

              <div className="chat-messages-wrap">
                <div
                  ref={messagesElRef}
                  className="chat-messages"
                  onScroll={handleMessagesScroll}
                  role="log"
                  aria-label="Nội dung tin nhắn"
                >
                  {loadingOlder && (
                    <div className="form-hint" style={{ textAlign: 'center', margin: '0.25rem 0' }}>
                      Đang tải tin nhắn cũ...
                    </div>
                  )}
                  {!loadingOlder && !hasMoreHistory && messages.length > 0 && (
                    <div className="form-hint" style={{ textAlign: 'center', fontSize: '0.76rem' }}>
                      Đã hiển thị toàn bộ lịch sử trò chuyện
                    </div>
                  )}

                  {messages.length === 0 ? (
                    <div className="form-hint" style={{ textAlign: 'center', margin: '1rem 0' }}>
                      Chưa có tin nhắn. Hãy gửi lời chào hoặc hỏi thêm thông tin về món đồ nhé!
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className={`msg-bubble ${m.isMine ? 'mine' : 'theirs'}`}>
                        <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
                        <div className="msg-time">
                          {m.senderName} • {formatDateTime(m.createdAt)}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {hasNewBelow && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm chat-new-msg-btn"
                    onClick={handleJumpToLatest}
                  >
                    <ArrowDown size={14} />
                    <span>Có tin nhắn mới</span>
                  </button>
                )}
              </div>

              <form onSubmit={handleSend} className="row" style={{ flexShrink: 0 }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Nhập tin nhắn..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                  style={{ flex: 1 }}
                />
                <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
                  <Send size={16} />
                  <span>Gửi</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {showReportModal && activeConv && (
        <ReportModal
          listingId={activeConv.listingId}
          conversationId={activeConv.id}
          contextTitle={`Hội thoại với ${activeConv.counterpartName} (${activeConv.listingTitle})`}
          onClose={() => setShowReportModal(false)}
          onSubmitted={() => {
            setShowReportModal(false);
            setNotice('Đã gửi báo cáo vấn đề thành công. Bạn có thể theo dõi tại mục Báo cáo.');
          }}
        />
      )}
    </div>
  );
}
