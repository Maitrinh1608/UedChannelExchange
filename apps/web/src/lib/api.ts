const API_BASE = import.meta.env.VITE_API_BASE || '/api';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface User {
  id: string;
  studentId: string;
  fullName: string;
  role: 'student' | 'manager';
  cardVerified: boolean;
  cardVerifiedAt: string | null;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
}

export interface AttachmentItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
  url: string;
}

export interface Listing {
  id: string;
  authorId: string;
  authorName: string;
  type: 'sell' | 'giveaway' | 'wanted';
  title: string;
  categoryId: string;
  categoryName: string;
  description: string;
  itemCondition: string | null;
  pickupArea: string;
  price: number | null;
  budget: number | null;
  moderationStatus: 'pending' | 'approved' | 'rejected';
  fulfillmentStatus: 'available' | 'reserved' | 'completed';
  rejectionReason: string | null;
  reviewedAt: string | null;
  isDemo: boolean;
  images: AttachmentItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  listingId: string;
  listingTitle: string;
  listingType: 'sell' | 'giveaway' | 'wanted';
  listingPrice: number | null;
  listingFulfillmentStatus: 'available' | 'reserved' | 'completed';
  counterpartName: string;
  isBuyer: boolean;
  lastMessage: string | null;
  lastMessageAt: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  isMine: boolean;
  body: string;
  createdAt: string;
}

export interface ReportItem {
  id: string;
  reporterName?: string;
  listingId: string | null;
  listingTitle: string | null;
  conversationId: string | null;
  issueType: string;
  description: string;
  status: 'pending' | 'in_progress' | 'resolved';
  resolutionNote: string | null;
  handledAt: string | null;
  evidence: AttachmentItem[];
  createdAt: string;
  updatedAt: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      (data && typeof data.error === 'string' && data.error) ||
        `Yêu cầu thất bại (mã lỗi ${res.status}).`,
      res.status
    );
  }
  return data as T;
}

export const api = {
  getMe: () => request<{ user: User | null }>('/auth/me'),
  register: (payload: {
    fullName: string;
    studentId: string;
    password: string;
    confirmPassword: string;
    cardVerified: true;
  }) =>
    request<{ message: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { studentId: string; password: string }) =>
    request<{ user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  getCategories: () => request<{ categories: Category[] }>('/categories'),

  getListings: (params: Record<string, string>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ listings: Listing[] }>(`/listings${suffix}`);
  },
  getMyListings: () => request<{ listings: Listing[] }>('/listings/mine'),
  getListing: (id: string) => request<{ listing: Listing }>(`/listings/${id}`),
  createListing: (payload: Record<string, unknown>) =>
    request<{ id: string; moderationStatus: string; message: string }>('/listings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateListing: (id: string, payload: Record<string, unknown>) =>
    request<{ id: string; moderationStatus: string; message: string }>(`/listings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateFulfillment: (id: string, fulfillmentStatus: 'available' | 'reserved' | 'completed') =>
    request<{ id: string; fulfillmentStatus: string }>(`/listings/${id}/fulfillment`, {
      method: 'PATCH',
      body: JSON.stringify({ fulfillmentStatus }),
    }),
  deleteListing: (id: string) =>
    request<{ ok: boolean }>(`/listings/${id}`, { method: 'DELETE' }),

  uploadFile: (purpose: 'listing' | 'evidence', file: File) => {
    const form = new FormData();
    form.append('purpose', purpose);
    form.append('file', file);
    return request<{ file: AttachmentItem }>('/files/upload', {
      method: 'POST',
      body: form,
    });
  },

  startConversation: (listingId: string) =>
    request<{ conversationId: string; reused: boolean }>('/conversations', {
      method: 'POST',
      body: JSON.stringify({ listingId }),
    }),
  getConversations: () => request<{ conversations: ConversationSummary[] }>('/conversations'),
  getMessages: (conversationId: string) =>
    request<{
      conversation: {
        id: string;
        listingId: string;
        listingTitle: string;
        listingType: 'sell' | 'giveaway' | 'wanted';
        listingPrice: number | null;
        listingPickupArea: string;
        listingFulfillmentStatus: 'available' | 'reserved' | 'completed';
        counterpartName: string;
      };
      messages: ChatMessage[];
    }>(`/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: string, body: string) =>
    request<{ message: ChatMessage }>(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  createReport: (payload: {
    listingId?: string | null;
    conversationId?: string | null;
    issueType: string;
    description: string;
    attachmentIds: string[];
  }) =>
    request<{ id: string; status: string; message: string }>('/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMyReports: () => request<{ reports: ReportItem[] }>('/reports/mine'),

  managerGetListings: (status: string) =>
    request<{ listings: Listing[] }>(`/manager/listings?status=${encodeURIComponent(status)}`),
  managerReviewListing: (id: string, decision: 'approved' | 'rejected', reason?: string) =>
    request<{ id: string; moderationStatus: string; message: string }>(
      `/manager/listings/${id}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      }
    ),
  managerGetReports: (status: string) =>
    request<{ reports: ReportItem[] }>(`/manager/reports?status=${encodeURIComponent(status)}`),
  managerUpdateReport: (
    id: string,
    status: 'pending' | 'in_progress' | 'resolved',
    resolutionNote?: string
  ) =>
    request<{ id: string; status: string; message: string }>(`/manager/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, resolutionNote }),
    }),
};
