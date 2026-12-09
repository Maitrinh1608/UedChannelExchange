import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function StudentFooter() {
  const { user, openAuthModal } = useAuth();

  return (
    <footer className="footer mt-auto bg-[#0c2340] px-4 py-8 text-sm text-white/80">
      <div className="mx-auto max-w-[1120px]">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <div className="mb-2.5 flex items-center gap-2.5">
              <img
                src="/ued-logo.jpg"
                alt="Logo UED"
                className="h-8 w-8 rounded-full border-2 border-[#facc15] bg-white object-cover"
              />
              <strong className="text-base text-white">UedChannelExchange</strong>
            </div>
            <p className="m-0 leading-relaxed">
              Kênh thanh lý, tặng 0đ và tìm đồ dùng sinh hoạt dành riêng cho sinh viên Trường Đại
              học Sư phạm – Đại học Đà Nẵng.
            </p>
          </div>

          <div>
            <h3 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-white">
              Điều hướng nhanh
            </h3>
            <ul className="m-0 list-none space-y-1.5 p-0">
              <li>
                <Link to="/" className="text-white/80 hover:text-white">
                  Trang chủ
                </Link>
              </li>
              {!user ? (
                <>
                  <li>
                    <button
                      type="button"
                      className="cursor-pointer bg-transparent p-0 text-left text-white/80 hover:text-white hover:underline"
                      onClick={(e) =>
                        openAuthModal({
                          tab: 'login',
                          redirectTo: '/post',
                          triggerEl: e.currentTarget,
                        })
                      }
                    >
                      Đăng tin mới
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="cursor-pointer bg-transparent p-0 text-left text-white/80 hover:text-white hover:underline"
                      onClick={(e) => openAuthModal({ tab: 'login', triggerEl: e.currentTarget })}
                    >
                      Đăng nhập / Đăng ký
                    </button>
                  </li>
                </>
              ) : user.role === 'student' ? (
                <>
                  <li>
                    <Link to="/post" className="text-white/80 hover:text-white">
                      Đăng tin mới
                    </Link>
                  </li>
                  <li>
                    <Link to="/messages" className="text-white/80 hover:text-white">
                      Tin nhắn
                    </Link>
                  </li>
                  <li>
                    <Link to="/profile" className="text-white/80 hover:text-white">
                      Hồ sơ cá nhân
                    </Link>
                  </li>
                </>
              ) : user.role === 'manager' ? (
                <li>
                  <Link to="/manager/listings" className="text-white/80 hover:text-white">
                    Khu vực Quản lý
                  </Link>
                </li>
              ) : (
                <li>
                  <Link to="/admin/overview" className="text-white/80 hover:text-white">
                    Khu vực Quản trị
                  </Link>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h3 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-white">
              Giao nhận & An toàn
            </h3>
            <ul className="m-0 list-none space-y-1.5 p-0 text-white/80">
              <li>Chỉ giao nhận trực tiếp quanh khu vực trường, KTX UED và Hòa Khánh.</li>
              <li>Kiểm tra kỹ món đồ trước khi nhận, trao đổi điểm hẹn cụ thể qua chat.</li>
              <li>Dùng nút Báo vấn đề kèm ảnh/video minh chứng nếu phát sinh sự cố.</li>
            </ul>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-white/70">
          <span>© {new Date().getFullYear()} UedChannelExchange</span>
          <span>
            Phát triển bởi{' '}
            <a
              href="https://github.com/Kad1711"
              target="_blank"
              rel="noreferrer"
              className="footer-copyright-link font-bold text-[#facc15] hover:underline"
            >
              Kad1711
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
