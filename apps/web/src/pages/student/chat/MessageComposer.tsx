import React from 'react';
import { Send } from 'lucide-react';

interface MessageComposerProps {
  draft: string;
  sending: boolean;
  onDraftChange: (value: string) => void;
  onSend: (e: React.FormEvent) => void;
}

export function MessageComposer({
  draft,
  sending,
  onDraftChange,
  onSend,
}: MessageComposerProps) {
  return (
    <form onSubmit={onSend} className="chat-composer">
      <input
        type="text"
        className="input chat-composer-input"
        placeholder="Nhập tin nhắn..."
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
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
  );
}
