import { Link } from 'react-router-dom';
import type { User } from '../lib/api';

export function StudentRoleNotice({ user }: { user: User }) {
  const portal =
    user.role === 'admin'
      ? { to: '/admin/listing-types', label: 'Đi tới trang Quản trị (Admin)' }
      : { to: '/manager/listings', label: 'Đi tới trang Quản lý (Manager)' };

  return (
    <div className="card narrow-container" style={{ textAlign: 'center' }}>
      <h1 className="page-heading">Chức năng dành riêng cho Sinh viên</h1>
      <div className="alert alert-warning">
        Tài khoản hiện tại đang ở vai trò{' '}
        <strong>{user.role === 'admin' ? 'Admin' : 'Manager'}</strong>, không sử dụng chức năng
        đăng tin, nhắn tin hoặc báo cáo của sinh viên.
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link to={portal.to} className="btn btn-primary">
          {portal.label}
        </Link>
        <Link to="/" className="btn btn-secondary">
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
