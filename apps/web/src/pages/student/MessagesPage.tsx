import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Flag, Send } from 'lucide-react';
import { api, type ChatMessage, type ConversationSummary } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatVnd } from '../../lib/format';
import { ReportModal } from '../../components/ReportModal';
import { StudentRoleNotice } from '../../components/StudentRoleGuard';

export function MessagesPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const { user, loading: authLoading } = useAuth();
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
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate(`/login?redirect=${encodeURIComponent(conversationId ? `/messages/${conversationId}` : '/messages')}`, {
        replace: true,
      });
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

  const loadMessages = useCallback(async (id: string, silent = false) => {
    if (!silent) setLoadingMessages(true);
    try {
      const res = await api.getMessages(id);
      setActiveConv(res.conversation);
      setMessages(res.messages);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải cuộc trò chuyện.');
      setActiveConv(null);
      setMessages([]);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'student') {
      void loadConversations();
    } else if (user) {
      setLoadingList(false);
    }
  }, [user, loadConversations]);

  useEffect(() => {
    if (!user || !conversationId) {
      setActiveConv(null);
      setMessages([]);
      return;
    }
    void loadMessages(conversationId, false);

    // Cập nhật định kỳ mỗi 4 giây khi cuộc trò chuyện đang mở
    const timer = window.setInterval(() => {
      void loadMessages(conversationId, true);
      void loadConversations();
    }, 4000);

    return () => window.clearInterval(timer);
  }, [user, conversationId, loadMessages, loadConversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!conversationId || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await api.sendMessage(conversationId, draft.trim());
      setMessages((prev) => [...prev, res.message]);
      setDraft('');
      void loadConversations();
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
        <div className="card">
          <h2 style={{ margin: '0 0 0.65rem', fontSize: '1rem', color: '#123a6d' }}>
            Hội thoại ({conversations.length})
          </h2>
          {conversations.length === 0 ? (
            <div className="form-hint">
              Chưa có cuộc trò chuyện nào. Bạn có thể bấm "Nhắn tin" trên bất kỳ bài đăng công khai
              nào.
            </div>
          ) : (
            conversations.map((conv) => (
              <Link
                key={conv.id}
                to={`/messages/${conv.id}`}
                className={`chat-list-item${conv.id === conversationId ? ' active' : ''}`}
              >
                <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{conv.counterpartName}</div>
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
                  }}
                >
                  {conv.lastMessage || 'Bắt đầu cuộc trò chuyện...'}
                </div>
              </Link>
            ))
          )}
        </div>

        <div className="card">
          {!conversationId ? (
            <div className="empty-state" style={{ border: 'none' }}>
              Chọn một cuộc trò chuyện ở danh sách bên cạnh để xem và gửi tin nhắn.
            </div>
          ) : loadingMessages ? (
            <div className="empty-state" style={{ border: 'none' }}>
              Đang tải tin nhắn...
            </div>
          ) : !activeConv ? (
            <div className="empty-state" style={{ border: 'none' }}>
              Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.
            </div>
          ) : (
            <>
              <div
                className="row-between"
                style={{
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

              <div className="chat-messages">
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
                <div ref={endRef} />
              </div>

              <form onSubmit={handleSend} className="row">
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
