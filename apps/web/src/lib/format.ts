export function formatVnd(amount: number | null | undefined): string {
  if (amount == null) return 'Thỏa thuận';
  if (amount === 0) return '0đ';
  return `${amount.toLocaleString('vi-VN')}đ`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getListingTypeLabel(type: 'sell' | 'giveaway' | 'wanted'): string {
  switch (type) {
    case 'sell':
      return 'Bán thanh lý';
    case 'giveaway':
      return 'Tặng 0đ';
    case 'wanted':
      return 'Tìm đồ';
  }
}

export function getFulfillmentLabel(
  status: 'available' | 'reserved' | 'completed',
  type: 'sell' | 'giveaway' | 'wanted'
): string {
  if (status === 'available') {
    return type === 'wanted' ? 'Đang tìm' : 'Còn đồ';
  }
  if (status === 'reserved') {
    return 'Đã hẹn';
  }
  return type === 'wanted' ? 'Đã tìm được' : 'Đã giao';
}

export function getModerationLabel(status: 'pending' | 'approved' | 'rejected'): string {
  switch (status) {
    case 'pending':
      return 'Chờ duyệt';
    case 'approved':
      return 'Đã duyệt';
    case 'rejected':
      return 'Bị từ chối';
  }
}

export function getReportStatusLabel(status: 'pending' | 'in_progress' | 'resolved'): string {
  switch (status) {
    case 'pending':
      return 'Chờ xử lý';
    case 'in_progress':
      return 'Đang xử lý';
    case 'resolved':
      return 'Đã xử lý';
  }
}
