import { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { requireAuth, requireStudent } from '../../lib/auth';
import { generateId } from '../../lib/crypto';
import { createConversationSchema, sendMessageSchema } from '../../lib/validation';
import { enforceRateRules, RATE_LIMIT_POLICIES } from '../../lib/rate-limit';

export const conversationRoutes = new Hono<AppContextEnv>();

conversationRoutes.use('*', requireAuth);

conversationRoutes.post('/', requireStudent, async (c) => {
  const user = c.get('user')!;
  const limited = await enforceRateRules(c, [
    {
      key: `limit:conv:create:${user.id}`,
      limit: RATE_LIMIT_POLICIES.CONVERSATION_CREATE_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã tạo quá nhiều cuộc trò chuyện trong giờ qua. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const body = await c.req.json().catch(() => null);
  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Thiếu mã bài đăng hợp lệ.' }, 400);
  }

  const listing = await c.env.DB.prepare(
    `SELECT id, author_id, moderation_status FROM listings WHERE id = ?`
  )
    .bind(parsed.data.listingId)
    .first<{ id: string; author_id: string; moderation_status: string }>();

  if (!listing || listing.moderation_status !== 'approved') {
    return c.json({ error: 'Bài đăng không tồn tại hoặc chưa được công khai.' }, 404);
  }

  if (listing.author_id === user.id) {
    return c.json({ error: 'Bạn không thể tạo cuộc trò chuyện với chính bài đăng của mình.' }, 400);
  }

  // Tái sử dụng cuộc trò chuyện cho cùng bài đăng và cùng hai người dùng
  const existing = await c.env.DB.prepare(
    `SELECT id FROM conversations WHERE listing_id = ? AND buyer_id = ?`
  )
    .bind(listing.id, user.id)
    .first<{ id: string }>();

  if (existing) {
    return c.json({ conversationId: existing.id, reused: true });
  }

  const id = generateId();
  const nowIso = new Date().toISOString();

  try {
    await c.env.DB.prepare(
      `INSERT INTO conversations (id, listing_id, buyer_id, seller_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(id, listing.id, user.id, listing.author_id, nowIso, nowIso)
      .run();
    return c.json({ conversationId: id, reused: false }, 201);
  } catch {
    const fallback = await c.env.DB.prepare(
      `SELECT id FROM conversations WHERE listing_id = ? AND buyer_id = ?`
    )
      .bind(listing.id, user.id)
      .first<{ id: string }>();
    if (fallback) {
      return c.json({ conversationId: fallback.id, reused: true });
    }
    throw new Error('Không thể tạo cuộc trò chuyện');
  }
});

conversationRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const result = await c.env.DB.prepare(
    `SELECT c.id, c.listing_id, c.buyer_id, c.seller_id, c.created_at, c.updated_at,
            l.title AS listing_title, l.type AS listing_type, l.price AS listing_price,
            l.fulfillment_status AS listing_fulfillment_status,
            buyer.full_name AS buyer_name,
            seller.full_name AS seller_name,
            (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
            (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_at
     FROM conversations c
     JOIN listings l ON l.id = c.listing_id
     JOIN users buyer ON buyer.id = c.buyer_id
     JOIN users seller ON seller.id = c.seller_id
     WHERE c.buyer_id = ? OR c.seller_id = ?
     ORDER BY COALESCE(last_message_at, c.updated_at) DESC`
  )
    .bind(user.id, user.id)
    .all<{
      id: string;
      listing_id: string;
      buyer_id: string;
      seller_id: string;
      created_at: string;
      updated_at: string;
      listing_title: string;
      listing_type: string;
      listing_price: number | null;
      listing_fulfillment_status: string;
      buyer_name: string;
      seller_name: string;
      last_message: string | null;
      last_message_at: string | null;
    }>();

  // CHÚ Ý: Không bao giờ trả về student_id trong chat!
  const conversations = (result.results || []).map((row) => ({
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    listingType: row.listing_type,
    listingPrice: row.listing_price,
    listingFulfillmentStatus: row.listing_fulfillment_status,
    counterpartName: row.buyer_id === user.id ? row.seller_name : row.buyer_name,
    isBuyer: row.buyer_id === user.id,
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at || row.updated_at,
    createdAt: row.created_at,
  }));

  return c.json({ conversations });
});

conversationRoutes.get('/:id/messages', async (c) => {
  const user = c.get('user')!;
  const id = c.req.param('id');

  const conv = await c.env.DB.prepare(
    `SELECT c.id, c.listing_id, c.buyer_id, c.seller_id,
            l.title AS listing_title, l.type AS listing_type, l.price AS listing_price,
            l.pickup_area AS listing_pickup_area, l.fulfillment_status AS listing_fulfillment_status,
            buyer.full_name AS buyer_name,
            seller.full_name AS seller_name
     FROM conversations c
     JOIN listings l ON l.id = c.listing_id
     JOIN users buyer ON buyer.id = c.buyer_id
     JOIN users seller ON seller.id = c.seller_id
     WHERE c.id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      listing_id: string;
      buyer_id: string;
      seller_id: string;
      listing_title: string;
      listing_type: string;
      listing_price: number | null;
      listing_pickup_area: string;
      listing_fulfillment_status: string;
      buyer_name: string;
      seller_name: string;
    }>();

  if (!conv) {
    return c.json({ error: 'Không tìm thấy cuộc trò chuyện.' }, 404);
  }

  // CHỈ 2 người tham gia mới được đọc tin nhắn
  if (conv.buyer_id !== user.id && conv.seller_id !== user.id) {
    return c.json({ error: 'Bạn không có quyền xem cuộc trò chuyện này.' }, 403);
  }

  const msgs = await c.env.DB.prepare(
    `SELECT m.id, m.sender_id, u.full_name AS sender_name, m.body, m.created_at
     FROM messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = ?
     ORDER BY m.created_at ASC`
  )
    .bind(id)
    .all<{
      id: string;
      sender_id: string;
      sender_name: string;
      body: string;
      created_at: string;
    }>();

  return c.json({
    conversation: {
      id: conv.id,
      listingId: conv.listing_id,
      listingTitle: conv.listing_title,
      listingType: conv.listing_type,
      listingPrice: conv.listing_price,
      listingPickupArea: conv.listing_pickup_area,
      listingFulfillmentStatus: conv.listing_fulfillment_status,
      counterpartName: conv.buyer_id === user.id ? conv.seller_name : conv.buyer_name,
    },
    messages: (msgs.results || []).map((m) => ({
      id: m.id,
      senderId: m.sender_id,
      senderName: m.sender_name,
      isMine: m.sender_id === user.id,
      body: m.body,
      createdAt: m.created_at,
    })),
  });
});

conversationRoutes.post('/:id/messages', async (c) => {
  const user = c.get('user')!;
  const limited = await enforceRateRules(c, [
    {
      key: `limit:chat:msg:${user.id}`,
      limit: RATE_LIMIT_POLICIES.CHAT_MESSAGE_MINUTE_MAX,
      windowSeconds: 60,
      message: 'Bạn đang gửi tin nhắn quá nhanh (tối đa 30 tin/phút). Vui lòng chậm lại một chút.',
    },
  ]);
  if (limited) return limited;

  const id = c.req.param('id');

  const conv = await c.env.DB.prepare(
    'SELECT id, buyer_id, seller_id FROM conversations WHERE id = ?'
  )
    .bind(id)
    .first<{ id: string; buyer_id: string; seller_id: string }>();

  if (!conv) {
    return c.json({ error: 'Không tìm thấy cuộc trò chuyện.' }, 404);
  }
  if (conv.buyer_id !== user.id && conv.seller_id !== user.id) {
    return c.json({ error: 'Bạn không có quyền gửi tin trong cuộc trò chuyện này.' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = sendMessageSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Tin nhắn không hợp lệ.' }, 400);
  }

  const msgId = generateId();
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO messages (id, conversation_id, sender_id, body, created_at)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(msgId, id, user.id, parsed.data.body, nowIso)
    .run();

  await c.env.DB.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?')
    .bind(nowIso, id)
    .run();

  return c.json(
    {
      message: {
        id: msgId,
        senderId: user.id,
        senderName: user.fullName,
        isMine: true,
        body: parsed.data.body,
        createdAt: nowIso,
      },
    },
    201
  );
});
