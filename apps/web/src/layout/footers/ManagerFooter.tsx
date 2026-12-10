import { APP_DISPLAY_NAME } from '../../lib/constants';

export function ManagerFooter() {
  return (
    <footer className="mt-auto border-t border-[#e7dbc9] bg-[#fdfaf5] px-4 py-3 text-xs text-[#5c6b7d]">
      <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-2">
        <span>{APP_DISPLAY_NAME} • Khu vực Quản lý vận hành (Manager)</span>
        <span>
          Phát triển bởi{' '}
          <a
            href="https://github.com/Kad1711"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#123a6d] hover:underline"
          >
            Kad1711
          </a>
        </span>
      </div>
    </footer>
  );
}
