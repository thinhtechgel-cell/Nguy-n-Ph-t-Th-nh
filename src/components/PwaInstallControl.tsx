import React, { useState } from 'react';
import { Smartphone, X, WifiOff, Download } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PwaInstallControl: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) return;
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        title="Cài đặt ứng dụng lên điện thoại Android / thiết bị"
        className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-emerald-500/40 bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] md:min-h-0"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5" />
        ) : (
          <Smartphone className="w-3.5 h-3.5" />
        )}
        <span>Cài App Android</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#111827] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Thủy Lực Đô Thị"
                  className="w-10 h-10 rounded-lg border border-slate-700"
                />
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Cài Thủy Lực Đô Thị lên Điện thoại
                  </h3>
                  <p className="text-xs text-slate-400">
                    Chạy toàn màn hình & hoạt động ngoại tuyến (Offline PWA)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                <p className="font-semibold text-cyan-300">Hướng dẫn trên iPhone / iPad (Safari):</p>
                <ol className="list-decimal pl-4 space-y-1.5">
                  <li>
                    Nhấn nút <strong className="text-slate-100">Chia sẻ (Share)</strong> ở thanh công cụ dưới cùng của Safari.
                  </li>
                  <li>
                    Cuộn xuống và chọn <strong className="text-slate-100">Thêm vào MH chính (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    Nhấn <strong className="text-slate-100">Thêm</strong> để hoàn tất biểu tượng ứng dụng.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                <p className="font-semibold text-emerald-300">
                  Hướng dẫn cài đặt nhanh trên Android (Google Chrome):
                </p>
                <ol className="list-decimal pl-4 space-y-1.5">
                  <li>
                    Mở đường dẫn ứng dụng trực tiếp bằng <strong className="text-slate-100">Chrome trên điện thoại Android</strong> (không mở bên trong khung nhúng).
                  </li>
                  <li>
                    Nhấn nút <strong className="text-slate-100">Menu (⋮)</strong> ở góc trên bên phải trình duyệt Chrome.
                  </li>
                  <li>
                    Chọn <strong className="text-slate-100">Cài đặt ứng dụng (Install app)</strong> hoặc <strong className="text-slate-100">Thêm vào màn hình chính</strong>.
                  </li>
                  <li>
                    Xác nhận <strong className="text-slate-100">Cài đặt</strong> — Android sẽ tạo gói WebAPK và biểu tượng <span className="font-mono text-cyan-300">Thủy Lực</span> ngay trên màn hình chính.
                  </li>
                </ol>
                <div className="rounded bg-[#0B111E] border border-slate-800 p-2.5 text-[11px] text-slate-400">
                  Mẹo: Khi mở trực tiếp trên Chrome Android, nút <strong className="text-emerald-300">Cài App Android</strong> này sẽ tự động bật hộp thoại cài đặt 1 chạm của hệ thống.
                </div>
              </div>
            )}

            <button
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-18 md:bottom-4 left-3 z-50 flex items-center gap-2 rounded-md border border-amber-500/40 bg-[#111827]/95 px-3 py-1.5 text-xs font-medium text-amber-300 shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
      <span>Chế độ ngoại tuyến — Toàn bộ tính toán thủy lực & PSO vẫn hoạt động bình thường</span>
    </div>
  );
};
