import React, { useState } from 'react';
import { BookOpen, ExternalLink, KeyRound, MapPin, ShieldCheck, X } from 'lucide-react';

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenApiModal: () => void;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  onClose,
  onOpenApiModal,
}) => {
  const [tab, setTab] = useState<'api' | 'quickstart'>('api');

  if (!isOpen) return null;

  return (
    <div
      data-testid="user-guide-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#191c21] border border-white/10 shadow-2xl text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#191c21]/95 backdrop-blur-md px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-400 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-zinc-100">
                使用說明書與 Google Maps API 取得教學
              </h2>
              <p className="text-[11px] text-zinc-400">
                5 分鐘上手智慧排程與即時地圖景點同步
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#111316] text-xs">
            <button
              type="button"
              data-testid="guide-tab-api"
              onClick={() => setTab('api')}
              className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'api'
                  ? 'bg-teal-500 text-zinc-950 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Google Maps API 取得教學
            </button>
            <button
              type="button"
              data-testid="guide-tab-quickstart"
              onClick={() => setTab('quickstart')}
              className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'quickstart'
                  ? 'bg-teal-500 text-zinc-950 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              系統操作指南
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs leading-relaxed text-zinc-300">
          {tab === 'api' ? (
            <>
              <div className="rounded-xl bg-teal-500/10 border border-teal-400/20 p-3.5 text-teal-200 space-y-1">
                <div className="font-semibold text-teal-300">
                  不填 API 金鑰也能免費使用！
                </div>
                <p className="text-[11px] text-teal-200/85">
                  未連接金鑰時，系統會自動使用「內建精選景點＋OpenStreetMap 地圖資料庫」與免費「OSRM 真實路網」。若希望取得 Google 最新星等、評論數與更齊全的餐廳店家，再依以下步驟申請金鑰即可。
                </p>
              </div>

              <ol className="space-y-3">
                <li className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                  <div className="font-bold text-zinc-100">
                    步驟 1：建立 Google Cloud 專案
                  </div>
                  <p className="text-zinc-400">
                    前往{' '}
                    <a
                      href="https://console.cloud.google.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-teal-400 hover:underline inline-flex items-center gap-0.5 font-medium"
                    >
                      Google Cloud Console
                      <ExternalLink className="w-3 h-3" />
                    </a>{' '}
                    登入您的 Google 帳號，點擊左上角專案選單 →「新增專案」（例如命名為 <code className="px-1.5 py-0.5 rounded bg-[#111316] text-zinc-200">smart-day-trip</code>）。
                  </p>
                </li>

                <li className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                  <div className="font-bold text-zinc-100">
                    步驟 2：啟用帳單帳戶（含每月免費額度）
                  </div>
                  <p className="text-zinc-400">
                    Google Maps Platform 需綁定帳單帳戶才能呼叫 API，Google 每月提供免費額度（個人日常排行程通常不會超出免費額度）。建議於「帳單 → 預算與快訊」設定預算提醒以確保安心使用。
                  </p>
                </li>

                <li className="rounded-xl bg-[#22262e] p-3.5 space-y-1.5">
                  <div className="font-bold text-zinc-100">
                    步驟 3：啟用兩項必要 API
                  </div>
                  <p className="text-zinc-400">
                    在左側選單進入「API 和服務 → 程式庫」，分別搜尋並點擊「啟用」：
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <span className="px-2.5 py-1 rounded-lg bg-[#111316] text-teal-300 font-semibold border border-white/10">
                      1. Maps JavaScript API
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-[#111316] text-teal-300 font-semibold border border-white/10">
                      2. Places API (New)
                    </span>
                  </div>
                </li>

                <li className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                  <div className="font-bold text-zinc-100">
                    步驟 4：建立並複製 API 金鑰
                  </div>
                  <p className="text-zinc-400">
                    前往「API 和服務 → 憑證」→ 點擊上方「+ 建立憑證」→ 選擇「API 金鑰」，即可取得 <code className="px-1.5 py-0.5 rounded bg-[#111316] text-zinc-200">AIza...</code> 開頭的金鑰字串。
                  </p>
                </li>

                <li className="rounded-xl bg-[#22262e] p-3.5 space-y-1.5">
                  <div className="font-bold text-zinc-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    步驟 5：設定金鑰安全限制（強烈建議）
                  </div>
                  <p className="text-zinc-400">
                    點擊剛建立的金鑰進入設定頁：
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-zinc-400">
                    <li>
                      <span className="text-zinc-200 font-medium">應用程式限制</span>：選擇「網站」，新增允許網址{' '}
                      <code className="px-1.5 py-0.5 rounded bg-[#111316] text-amber-300">
                        https://happyfarmer-dot.github.io/*
                      </code>
                    </li>
                    <li>
                      <span className="text-zinc-200 font-medium">API 限制</span>：選擇「限制金鑰」，僅勾選 <span className="text-zinc-200">Maps JavaScript API</span> 與 <span className="text-zinc-200">Places API (New)</span>。
                    </li>
                  </ul>
                </li>

                <li className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                  <div className="font-bold text-zinc-100">
                    步驟 6：貼回本系統即可啟用
                  </div>
                  <p className="text-zinc-400">
                    點擊下方按鈕或頁首「連接 Google Maps API」，貼上金鑰並儲存。金鑰<strong className="text-zinc-100">僅儲存在您自己的瀏覽器 localStorage</strong>，不會傳送至任何第三方伺服器。
                  </p>
                </li>
              </ol>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenApiModal();
                  }}
                  className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  立即貼上 API 金鑰
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                <div className="font-bold text-zinc-100">
                  01 · 釘選起始點與空間範圍
                </div>
                <p className="text-zinc-400">
                  先選擇縣市或直接點擊 01 欄位的「在地圖上釘選起始點」，點地圖任一處（或直接拖曳地圖上的紅點）即可設定出發點。調整「第一踩點最遠距離」與「景點間單趟上限」，系統會自動同步周邊景點。
                </p>
              </div>
              <div className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                <div className="font-bold text-zinc-100">
                  02 · 景點類型與 Google 評分篩選
                </div>
                <p className="text-zinc-400">
                  勾選偏好的景點類型、最低星等與評論數。若該區域符合高門檻的店家較少，系統會自動溫和放寬以確保行程完整。
                </p>
              </div>
              <div className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                <div className="font-bold text-zinc-100">
                  03 · 時間、節奏與 OSRM 真實路網
                </div>
                <p className="text-zinc-400">
                  設定「出發時間」與「回到出發點的時間」。開車／騎車／步行會自動串接免費 OSRM 路網計算真實車程與沿路折線，並自動預留回程車程，將預計返抵時間控制在設定時間前 30 分鐘內。
                </p>
              </div>
              <div className="rounded-xl bg-[#22262e] p-3.5 space-y-1">
                <div className="font-bold text-zinc-100">
                  04 · 預算對齊與行程微調匯出
                </div>
                <p className="text-zinc-400">
                  設定預算後，系統會盡量將預估總花費對齊在設定預算的 90%～100% 內。生成行程後，可單站「換一個」、鎖定必去、增減停留 15 分鐘、切換雨天室內備案，並一鍵匯出 Google Maps 多點導航、行程文字、行事曆 `.ics` 或分享連結。
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
