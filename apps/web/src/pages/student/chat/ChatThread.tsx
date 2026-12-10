import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, Flag, MoreVertical, Package } from 'lucide-react';
import type { ChatMessage } from '../../../lib/api';
import { formatDateTime, formatVnd } from '../../../lib/format';
import { MessageComposer } from './MessageComposer';

export interface ActiveConversationDetail {
  id: string;
  listingId: string;
  listingTitle: string;
  listingType: 'sell' | 'giveaway' | 'wanted';
  listingPrice: number | null;
  listingPickupArea: string;
  counterpartName: string;
}

interface ChatThreadProps {
  conversationId?: string;
  activeConv: ActiveConversationDetail | null;
  loadingMessages: boolean;
  loadingOlder: boolean;
  hasMoreHistory: boolean;
  hasNewBelow: boolean;
  messages: ChatMessage[];
  draft: string;
  sending: boolean;
  error: string | null;
  notice: string | null;
  activeMobileStyle?: React.CSSProperties;
  messagesElRef: React.RefObject<HTMLDivElement | null>;
  onBackToList: () => void;
  onScroll: () => void;
  onJumpToLatest: () => void;
  onDraftChange: (value: string) => void;
  onSend: (e: React.FormEvent) => void;
  onOpenReportModal: () => void;
}

export function ChatThread({
  conversationId,
  activeConv,
  loadingMessages,
  loadingOlder,
  hasMoreHistory,
  hasNewBelow,
  messages,
  draft,
  sending,
  error,
  notice,
  activeMobileStyle,
  messagesElRef,
  onBackToList,
  onScroll,
  onJumpToLatest,
  onDraftChange,
  onSend,
  onOpenReportModal,
}: ChatThreadProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [conversationId]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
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
              onClick={onBackToList}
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
              onClick={onBackToList}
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
              onClick={onBackToList}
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
                onClick={onOpenReportModal}
              >
                <Flag size={14} />
                <span>Báo vấn đề</span>
              </button>

              <div className="chat-menu-wrap" ref={menuRef}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm chat-menu-trigger"
                  aria-label="Tùy chọn hội thoại"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                >
                  <MoreVertical size={18} />
                </button>
                {menuOpen && (
                  <div className="chat-menu-dropdown" role="menu" aria-label="Tùy chọn hội thoại">
                    <Link
                      to={`/listings/${activeConv.listingId}`}
                      className="chat-menu-item"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      <Package size={15} />
                      <span>Xem bài đăng</span>
                    </Link>
                    <button
                      type="button"
                      className="chat-menu-item danger"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenReportModal();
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
              onScroll={onScroll}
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
                onClick={onJumpToLatest}
              >
                <ArrowDown size={14} />
                <span>Có tin nhắn mới</span>
              </button>
            )}
          </div>

          <MessageComposer
            draft={draft}
            sending={sending}
            onDraftChange={onDraftChange}
            onSend={onSend}
          />
        </>
      )}
    </div>
  );
}
