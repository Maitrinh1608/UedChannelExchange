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
  username: string | null;
  fullName: string;
  className: string | null;
  majorName: string | null;
  phone: string | null;
  hasZalo: boolean;
  email: string | null;
  avatarAttachmentId: string | null;
  avatarUrl: string | null;
  role: 'student' | 'manager' | 'admin';
  cardVerified: boolean;
  cardVerifiedAt: string | null;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  sortOrder?: number;
  isActive?: boolean;
  listingCount?: number;
}

export type PricingRule = 'sell_price' | 'free_zero' | 'wanted_budget';

export interface ListingTypeConfig {
  code: string;
  displayName: string;
  pricingRule: PricingRule;
  sortOrder: number;
  isActive: boolean;
  listingCount?: number;
}

export interface PickupAreaConfig {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  listingCount?: number;
}

export interface ItemConditionConfig {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  listingCount?: number;
}

export interface ManagerAccount {
  id: string;
  studentId: string;
  username: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  isLocked: boolean;
  lockReason: string | null;
  lockedAt: string | null;
  lockedByName: string | null;
  createdAt: string;
}

export interface StudentAccount {
  id: string;
  studentId: string;
  username: string | null;
  fullName: string;
  className: string | null;
  majorName: string | null;
  phone: string | null;
  hasZalo: boolean;
  email: string | null;
  cardVerified: boolean;
  cardVerifiedAt: string | null;
  isLocked: boolean;
  lockReason: string | null;
  lockedAt: string | null;
  lockedByName: string | null;
  listingCount: number;
  createdAt: string;
}

export interface ManagerStudentsResponse {
  stats: { total: number; active: number; locked: number };
  facets: { classes: string[]; majors: string[] };
  pagination: { page: number; pageSize: number; filteredTotal: number; totalPages: number };
  students: StudentAccount[];
}

export interface AdminOverviewData {
  students: { total: number; active: number; locked: number };
  managers: { total: number; active: number; locked: number };
  listings: { total: number; pending: number; approved: number; rejected: number };
  reports: { total: number; pending: number; inProgress: number; resolved: number; unresolved: number };
  range: { mode: '7d' | '30d' | 'custom'; from: string; to: string; days: number };
  periodTotals: { newListings: number; newStudents: number };
  series: Array<{ date: string; newListings: number; newStudents: number }>;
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
  type: string;
  typeName?: string;
  pricingRule?: PricingRule;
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
  unreadCount: number;
  hasUnread: boolean;
  createdAt: string;
}

export interface ChatMessage {
  seq?: number;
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
  sendRegisterEmailCode: (payload: { studentId: string }) =>
    request<{
      jobId: string | null;
      schoolEmail: string;
      status: string;
      statusMessage: string;
      expiresInMinutes: number;
    }>('/auth/register/email-code', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getRegisterEmailStatus: (jobId: string) =>
    request<{
      jobId: string;
      status: string;
      statusMessage: string;
      updatedAt: string;
    }>(`/auth/register/email-status/${jobId}`),
  getEmailStatus: (jobId: string) =>
    request<{
      jobId: string;
      status: string;
      statusMessage: string;
      updatedAt: string;
    }>(`/auth/email-status/${jobId}`),
  sendForgotPasswordEmailCode: (payload: { studentId: string }) =>
    request<{
      jobId: string | null;
      schoolEmail: string;
      status: string;
      statusMessage: string;
      expiresInMinutes: number;
    }>('/auth/forgot-password/email-code', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyForgotPasswordOtp: (payload: { studentId: string; code: string }) =>
    request<{ resetToken: string }>('/auth/forgot-password/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmForgotPassword: (payload: {
    resetToken: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request<{ message: string }>('/auth/forgot-password/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendProfileEmailCode: () =>
    request<{
      jobId: string | null;
      schoolEmail: string;
      status: string;
      statusMessage: string;
      expiresInMinutes: number;
    }>('/auth/profile/email-code', {
      method: 'POST',
    }),
  verifyProfileEmail: (payload: { code: string }) =>
    request<{ message: string; user: User }>('/auth/profile/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: {
    fullName: string;
    studentId: string;
    className?: string;
    majorName?: string;
    phone?: string;
    hasZalo?: boolean;
    password: string;
    confirmPassword: string;
    emailCode: string;
  }) =>
    request<{ message: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProfile: (payload: {
    fullName: string;
    className?: string | null;
    majorName?: string | null;
    phone?: string | null;
    hasZalo?: boolean;
    email?: string | null;
    avatarAttachmentId?: string | null;
  }) =>
    request<{ message: string; user: User }>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request<{ message: string }>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  login: (payload: { studentId: string; password: string }) =>
    request<{ user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyResetCode: (payload: { identifier: string; code: string }) =>
    request<{ resetToken: string }>('/auth/reset-password/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmResetPassword: (payload: {
    resetToken: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request<{ message: string }>('/auth/reset-password/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  getCategories: () => request<{ categories: Category[] }>('/categories'),
  getConfig: () =>
    request<{
      appName?: string;
      listingTypes: ListingTypeConfig[];
      categories: Category[];
      itemConditions: ItemConditionConfig[];
      pickupAreas: PickupAreaConfig[];
      supportContact: string;
      emailVerificationEnabled?: boolean;
      emailDailyQuotaReached?: boolean;
      emailDomain?: string;
    }>('/config'),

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

  uploadFile: (purpose: 'listing' | 'evidence' | 'avatar', file: File) => {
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
  getUnreadMessagesCount: () =>
    request<{ unreadCount: number; unreadConversationsCount: number }>('/conversations/unread-count'),
  getConversations: () =>
    request<{ conversations: ConversationSummary[]; totalUnreadCount: number }>('/conversations'),
  getMessages: (
    conversationId: string,
    params?: { limit?: number; before?: string; after?: number; markRead?: boolean }
  ) => {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.before) qs.set('before', params.before);
    if (params?.after !== undefined) qs.set('after', String(params.after));
    if (params?.markRead === false) qs.set('markRead', '0');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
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
      hasMore: boolean;
      nextCursor: string | null;
    }>(`/conversations/${conversationId}/messages${suffix}`);
  },
  markConversationRead: (conversationId: string) =>
    request<{ ok: boolean }>(`/conversations/${conversationId}/read`, { method: 'POST' }),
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
  managerGetStudents: (params: {
    q?: string;
    status?: string;
    className?: string;
    majorName?: string;
    from?: string;
    to?: string;
    sort?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return request<ManagerStudentsResponse>(`/manager/students?${qs.toString()}`);
  },
  managerLockStudent: (id: string, locked: boolean, reason?: string) =>
    request<{ ok: boolean; message: string }>(`/manager/students/${id}/lock`, {
      method: 'PATCH',
      body: JSON.stringify({ locked, reason }),
    }),

  adminGetOverview: (params: { range: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams({ range: params.range });
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    return request<AdminOverviewData>(`/admin/overview?${qs.toString()}`);
  },
  adminGetListingTypes: () => request<{ listingTypes: ListingTypeConfig[] }>('/admin/listing-types'),
  adminCreateListingType: (payload: {
    displayName: string;
    pricingRule: PricingRule;
    sortOrder: number;
    isActive: boolean;
  }) =>
    request<{ code: string; message: string }>('/admin/listing-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateListingType: (
    code: string,
    payload: { displayName: string; pricingRule?: PricingRule; sortOrder: number; isActive: boolean }
  ) =>
    request<{ ok: boolean; message: string }>(`/admin/listing-types/${code}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteListingType: (code: string) =>
    request<{ ok: boolean; message: string }>(`/admin/listing-types/${code}`, {
      method: 'DELETE',
    }),
  adminGetSupportContact: () => request<{ supportContact: string }>('/admin/support-contact'),
  adminUpdateSupportContact: (supportContact: string) =>
    request<{ ok: boolean; supportContact: string; message: string }>('/admin/support-contact', {
      method: 'PUT',
      body: JSON.stringify({ supportContact }),
    }),
  adminIssueManagerResetCode: (id: string) =>
    request<{ code: string; expiresAt: string; message: string }>(
      `/admin/managers/${id}/reset-code`,
      { method: 'POST' }
    ),
  adminGetCategories: () => request<{ categories: Category[] }>('/admin/categories'),
  adminCreateCategory: (payload: { name: string; sortOrder: number; isActive: boolean }) =>
    request<{ id: string; message: string }>('/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateCategory: (
    id: string,
    payload: { name: string; sortOrder: number; isActive: boolean }
  ) =>
    request<{ ok: boolean; message: string }>(`/admin/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteCategory: (id: string) =>
    request<{ ok: boolean; message: string }>(`/admin/categories/${id}`, { method: 'DELETE' }),
  adminGetPickupAreas: () => request<{ pickupAreas: PickupAreaConfig[] }>('/admin/pickup-areas'),
  adminCreatePickupArea: (payload: { name: string; sortOrder: number; isActive: boolean }) =>
    request<{ id: string; message: string }>('/admin/pickup-areas', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdatePickupArea: (
    id: string,
    payload: { name: string; sortOrder: number; isActive: boolean }
  ) =>
    request<{ ok: boolean; message: string }>(`/admin/pickup-areas/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeletePickupArea: (id: string) =>
    request<{ ok: boolean; message: string }>(`/admin/pickup-areas/${id}`, { method: 'DELETE' }),
  adminGetItemConditions: () =>
    request<{ itemConditions: ItemConditionConfig[] }>('/admin/item-conditions'),
  adminCreateItemCondition: (payload: { name: string; sortOrder: number; isActive: boolean }) =>
    request<{ id: string; message: string }>('/admin/item-conditions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateItemCondition: (
    id: string,
    payload: { name: string; sortOrder: number; isActive: boolean }
  ) =>
    request<{ ok: boolean; message: string }>(`/admin/item-conditions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteItemCondition: (id: string) =>
    request<{ ok: boolean; message: string }>(`/admin/item-conditions/${id}`, {
      method: 'DELETE',
    }),
  adminGetManagers: () => request<{ managers: ManagerAccount[] }>('/admin/managers'),
  adminUpdateManager: (id: string, payload: { fullName: string }) =>
    request<{ ok: boolean; fullName: string; message: string }>(`/admin/managers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminCreateManager: (payload: {
    fullName: string;
    username?: string;
    password: string;
  }) =>
    request<{ id: string; studentId: string; username: string | null; fullName: string; message: string }>(
      '/admin/managers',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  adminLockManager: (id: string, locked: boolean, reason?: string) =>
    request<{ ok: boolean; message: string }>(`/admin/managers/${id}/lock`, {
      method: 'PATCH',
      body: JSON.stringify({ locked, reason }),
    }),
};
