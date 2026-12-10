import { Link } from 'react-router-dom';
import type { ConversationSummary } from '../../../lib/api';

interface ConversationListProps {
  conversations: ConversationSummary[];
  activeConversationId?: string;
}

export function ConversationList({ conversations, activeConversationId }: ConversationListProps) {
  return (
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
            const isActive = conv.id === activeConversationId;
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
  );
}
