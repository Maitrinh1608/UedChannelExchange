import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, Flag, MoreVertical, Package, Send } from 'lucide-react';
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
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [isNarrowMobile, setIsNarrowMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 819px)').matches : false
  );
  const [mobileViewport, setMobileViewport] = useState<{ height: number; offsetTop: number } | null>(null);

  const messagesElRef = useRef<HTMLDivElement>(null);
  const threadMenuRef = useRef<HTMLDivElement>(null);
  const activeConvIdRef = useRef<string | undefined>(conversationId);
  const loadingOlderRef = useRef(false);
  const hasMoreRef = useRef(false);
  const nextCursorRef = useRef<string | null>(null);
  const latestSeqRef = useRef<number>(0);
  const scrollActionRef = useRef<PendingScrollAction>(null);
  const isUserNearBottomRef = useRef(true);
  const prevMobileHeightRef = useRef<number | null>(null);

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
        isUserNearBottomRef.current = true;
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

  useEffect(() => {
    setThreadMenuOpen(false);
    isUserNearBottomRef.current = true;
  }, [conversationId]);

  useEffect(() => {
    if (!threadMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (threadMenuRef.current && !threadMenuRef.current.contains(e.target as Node)) {
        setThreadMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThreadMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [threadMenuOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mql = window.matchMedia('(max-width: 819px)');
    const syncBreakpoint = () => setIsNarrowMobile(mql.matches);
    syncBreakpoint();
    mql.addEventListener('change', syncBreakpoint);
    return () => mql.removeEventListener('change', syncBreakpoint);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !isNarrowMobile || !conversationId) {
      setMobileViewport(null);
      prevMobileHeightRef.current = null;
      return undefined;
    }

    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const syncViewport = () => {
      const vv = window.visualViewport;
      const nextHeight = Math.round(vv ? vv.height : window.innerHeight);
      const nextOffsetTop = Math.round(vv ? vv.offsetTop : 0);
      const prevHeight = prevMobileHeightRef.current;
      prevMobileHeightRef.current = nextHeight;

      setMobileViewport({ height: nextHeight, offsetTop: nextOffsetTop });

      if (prevHeight !== null && nextHeight < prevHeight && isUserNearBottomRef.current) {
        window.requestAnimationFrame(() => {
          const el = messagesElRef.current;
          if (el) {
            el.scrollTop = el.scrollHeight;
          }
        });
      }
    };

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [isNarrowMobile, conversationId]);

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

    const nearBottomNow = isNearBottom(el);
    isUserNearBottomRef.current = nearBottomNow;

    if (el.scrollTop <= 36 && hasMoreRef.current && !loadingOlderRef.current && nextCursorRef.current) {
      void loadOlderMessages(conversationId);
    }

    if (nearBottomNow && hasNewBelow) {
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
    isUserNearBottomRef.current = true;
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
      isUserNearBottomRef.current = true;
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

  const activeMobileStyle =
    isNarrowMobile && conversationId && mobileViewport
      ? { top: `${mobileViewport.offsetTop}px`, height: `${mobileViewport.height}px` }
      : undefined;

  return (
    <div className={`chat-page${conversationId ? ' has-active-conv' : ''}`}>
      <div className="chat-page-heading">
        <h1 className="page-heading">Tin nhắn</h1>
        <p className="page-sub">
          Trao đổi trực tiếp tình trạng đồ và hẹn điểm giao nhận quanh khu vực trường/KTX.
        </p>

        {!conversationId && error && <div className="alert alert-error">{error}</div>}
        {!conversationId && notice && <div className="alert alert-success">{notice}</div>}
      </div>

      <div className={`chat-layout${conversationId ? ' has-active-conv' : ''}`}>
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

        <div className="card chat-thread-card" style={activeMobileStyle}>
          {!conversationId ? (
            <div className="empty-state" style={{ border: 'none', margin: 'auto' }}>
              Chọn một cuộc trò chuyện ở danh sách bên cạnh để xem và gửi tin nhắn.
            </div>
          ) : loadingMessages ? (
            <>
              <div className="chat-thread-header">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm chat-back-btn"
                  onClick={() => navigate('/messages')}
                >
                  <span aria-hidden="true">←</span>
                  <span>Hội thoại</span>
                </button>
                <div className="chat-thread-title-group">
                  <div className="chat-thread-counterpart">Đang tải cuộc trò chuyện...</div>
                </div>
              </div>
              <div className="empty-state" style={{ border: 'none', margin: 'auto' }}>
                Đang tải tin nhắn...
              </div>
            </>
          ) : !activeConv ? (
            <>
              <div className="chat-thread-header">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm chat-back-btn"
                  onClick={() => navigate('/messages')}
                >
                  <span aria-hidden="true">←</span>
                  <span>Hội thoại</span>
                </button>
                <div className="chat-thread-title-group">
                  <div className="chat-thread-counterpart">Không khả dụng</div>
                </div>
              </div>
              {error && <div className="alert alert-error chat-thread-alert">{error}</div>}
              <div className="empty-state" style={{ border: 'none', margin: 'auto' }}>
                Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.
              </div>
            </>
          ) : (
            <>
              <div className="chat-thread-header">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm chat-back-btn"
                  onClick={() => navigate('/messages')}
                >
                  <span aria-hidden="true">←</span>
                  <span>Hội thoại</span>
                </button>

                <div className="chat-thread-title-group">
                  <div className="chat-thread-counterpart">{activeConv.counterpartName}</div>
                  <div className="form-hint chat-thread-meta-desktop">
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
                  <div className="chat-thread-meta-mobile">
                    <Link to={`/listings/${activeConv.listingId}`}>
                      {activeConv.listingTitle}
                      {activeConv.listingType === 'sell'
                        ? ` · ${formatVnd(activeConv.listingPrice)}`
                        : activeConv.listingType === 'giveaway'
                          ? ' · 0đ'
                          : ''}
                    </Link>
                  </div>
                </div>

                <div className="chat-thread-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm chat-report-desktop-btn"
                    onClick={() => setShowReportModal(true)}
                  >
                    <Flag size={14} />
                    <span>Báo vấn đề</span>
                  </button>

                  <div className="chat-menu-wrap" ref={threadMenuRef}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm chat-menu-trigger"
                      aria-label="Tùy chọn hội thoại"
                      aria-haspopup="menu"
                      aria-expanded={threadMenuOpen}
                      onClick={() => setThreadMenuOpen((prev) => !prev)}
                    >
                      <MoreVertical size={18} />
                    </button>
                    {threadMenuOpen && (
                      <div className="chat-menu-dropdown" role="menu" aria-label="Tùy chọn hội thoại">
                        <Link
                          to={`/listings/${activeConv.listingId}`}
                          className="chat-menu-item"
                          role="menuitem"
                          onClick={() => setThreadMenuOpen(false)}
                        >
                          <Package size={15} />
                          <span>Xem bài đăng</span>
                        </Link>
                        <button
                          type="button"
                          className="chat-menu-item danger"
                          role="menuitem"
                          onClick={() => {
                            setThreadMenuOpen(false);
                            setShowReportModal(true);
                          }}
                        >
                          <Flag size={15} />
                          <span>Báo vấn đề</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {error && <div className="alert alert-error chat-thread-alert">{error}</div>}
              {notice && <div className="alert alert-success chat-thread-alert">{notice}</div>}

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

              <form onSubmit={handleSend} className="chat-composer">
                <input
                  type="text"
                  className="input chat-composer-input"
                  placeholder="Nhập tin nhắn..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                />
                <button
                  type="submit"
                  className="btn btn-primary chat-send-btn"
                  disabled={sending || !draft.trim()}
                >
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
