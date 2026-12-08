import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarPlus,
  Check,
  CloudRain,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  MapPin,
  Navigation,
  Pin,
  RefreshCw,
  Trash2,
  Utensils,
} from 'lucide-react';
import { CATEGORY_METAS } from '../data/pois';
import {
  buildGoogleCalendarStopUrl,
  buildGoogleCalendarTripUrl,
  buildGoogleMapsDirUrl,
  buildIcsContent,
  buildItineraryCsv,
  buildMarkdownItinerary,
  encodeTripToHash,
  isGoogleMapsWaypointsTruncated,
  type PoiSnapshot,
} from '../engine/export';
import { formatMinutes } from '../engine/scheduler';
import type { DayPlan, PlannerConfig, POI } from '../types/planner';

export interface SavedPlanSlot {
  id: string;
  label: string;
  savedAt: string;
  config: PlannerConfig;
  stopIds: string[];
  stopSnapshots?: PoiSnapshot[];
}

interface ItineraryTimelineProps {
  plan: DayPlan;
  config: PlannerConfig;
  allPois: POI[];
  focusedPoiId: string | null;
  generationKey?: number;
  savedPlans: SavedPlanSlot[];
  onFocusStop: (poiId: string) => void;
  onToggleLock: (poiId: string) => void;
  onRerollStop: (index: number) => void;
  onRemoveStop: (index: number) => void;
  onMoveStop: (index: number, direction: -1 | 1) => void;
  onAdjustStay: (poiId: string, deltaMinutes: number) => void;
  onToggleRainyPlanB: (originalPoi: POI) => void;
  onSavePlan: () => void;
  onLoadPlan: (slot: SavedPlanSlot) => void;
}

export const ItineraryTimeline: React.FC<ItineraryTimelineProps> = ({
  plan,
  config,
  allPois,
  focusedPoiId,
  generationKey = 0,
  savedPlans,
  onFocusStop,
  onToggleLock,
  onRerollStop,
  onRemoveStop,
  onMoveStop,
  onAdjustStay,
  onToggleRainyPlanB,
  onSavePlan,
  onLoadPlan,
}) => {
  const [copied, setCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [docsCopied, setDocsCopied] = useState(false);
  const gmapsUrl = buildGoogleMapsDirUrl(plan.stops, config);
  const gmapsTruncated = isGoogleMapsWaypointsTruncated(plan.stops, config);
  const gcalTripUrl = buildGoogleCalendarTripUrl(plan, config);

  const handleCopyShareLink = async () => {
    const hash = encodeTripToHash(config, plan);
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownItinerary(plan, config);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleDownloadIcs = () => {
    const ics = buildIcsContent(plan, config);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `day-trip-plan.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsvForSheets = () => {
    const csv = buildItineraryCsv(plan, config);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `day-trip-plan-sheets.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenGoogleDocs = async () => {
    const md = buildMarkdownItinerary(plan, config);
    try {
      await navigator.clipboard.writeText(md);
      setDocsCopied(true);
      setTimeout(() => setDocsCopied(false), 3000);
    } catch {
      // Fallback ignored
    }
    window.open('https://docs.new', '_blank', 'noopener,noreferrer');
  };

  const budgetPct = Math.min(
    100,
    Math.round((plan.totalCostNtd / Math.max(1, config.budgetNtd)) * 100)
  );

  return (
    <div id="itinerary-section" className="space-y-4 scroll-mt-16">
      {/* KPI & 預算摘要卡片 */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold tracking-tight text-zinc-100">
                智慧一日行程表
              </h2>
              {plan.returnArrivalMinutes !== undefined && (
                <span
                  data-testid="summary-return-arrival"
                  className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-300 ring-1 ring-inset ring-teal-600/20 tabular-nums"
                >
                  預計返抵 {formatMinutes(plan.returnArrivalMinutes)}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 tabular-nums">
              共 {plan.stops.length} 站 · 總移動 {plan.totalDistanceKm} km
              {plan.outboundLeg && (
                <span className="ml-1 text-zinc-400">
                  （含去程 {plan.outboundLeg.distanceKm} km · 約{' '}
                  {plan.outboundLeg.durationMinutes} 分）
                </span>
              )}
            </p>
          </div>

          <div className="text-right">
            <div
              data-testid="total-cost"
              className={`text-lg font-bold tracking-tight tabular-nums ${
                plan.isOverBudget ? 'text-rose-400' : 'text-zinc-100'
              }`}
            >
              NT$ {plan.totalCostNtd.toLocaleString()}
              <span className="text-xs font-normal text-zinc-400">
                {' '}
                / {config.budgetNtd.toLocaleString()}
              </span>
            </div>
            <div
              data-testid="budget-breakdown"
              className="text-[11px] text-zinc-400 tabular-nums"
            >
              門票 {plan.totalTicketAndActivityCost} · 餐飲 {plan.totalFoodCost} ·
              購物 {plan.totalShopCost} · 交通 {plan.totalTransitCost}
            </div>
          </div>
        </div>

        {/* 預算條 */}
        <div className="w-full h-1.5 rounded-full bg-[#22262e] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              plan.isOverBudget ? 'bg-rose-500' : 'bg-teal-500'
            }`}
            style={{ width: `${budgetPct}%` }}
          />
        </div>

        {/* 警告與提示橫幅 */}
        {plan.warnings.length > 0 && (
          <div className="space-y-1.5">
            {plan.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-xl bg-amber-500/10 ring-1 ring-inset ring-amber-400/25 px-3 py-2 text-xs text-amber-200"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* 匯出按鈕區 */}
        {plan.stops.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-white/[0.07]">
            <a
              data-testid="export-gmaps"
              href={gmapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition"
            >
              <Navigation className="w-3.5 h-3.5" />
              匯出 Google Maps 多點導航
            </a>
            {gmapsTruncated && (
              <p className="text-[11px] text-amber-300/90 text-center">
                提示：Google Maps 網址最多支援 9 個中途點，已自動帶入前 9 站與起終點。
              </p>
            )}

            {/* Google Workspace 快捷整合列（Calendar / Sheets / Docs） */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <a
                data-testid="export-gcal"
                href={gcalTripUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-3 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 ring-1 ring-inset ring-teal-400/25 text-xs font-medium flex items-center justify-center gap-1.5 transition"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                加入 Google 日曆
              </a>
              <button
                type="button"
                data-testid="export-gsheets"
                onClick={handleDownloadCsvForSheets}
                className="py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 ring-1 ring-inset ring-emerald-400/25 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                匯出試算表 (.csv)
              </button>
              <button
                type="button"
                data-testid="export-gdocs"
                onClick={handleOpenGoogleDocs}
                className="py-2 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 ring-1 ring-inset ring-sky-400/25 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {docsCopied ? '已複製，請於文件貼上' : '建立 Google 文件'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                data-testid="export-markdown"
                onClick={handleCopyMarkdown}
                className="py-2 px-3 rounded-xl bg-[#22262e] hover:bg-[#2b303a] text-zinc-300 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-400" />
                    已複製
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    複製文字
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="export-ics"
                onClick={handleDownloadIcs}
                className="py-2 px-3 rounded-xl bg-[#22262e] hover:bg-[#2b303a] text-zinc-300 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                下載 .ics
              </button>
              <button
                type="button"
                data-testid="export-share-url"
                onClick={handleCopyShareLink}
                className="py-2 px-3 rounded-xl bg-[#22262e] hover:bg-[#2b303a] text-zinc-300 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {shareCopied ? '已複製連結' : '分享連結'}
              </button>
              <button
                type="button"
                data-testid="save-plan-btn"
                onClick={onSavePlan}
                className="py-2 px-3 rounded-xl bg-[#22262e] hover:bg-[#2b303a] text-zinc-300 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                儲存方案
              </button>
            </div>
            {savedPlans.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="text-zinc-400">已存方案</span>
                {savedPlans.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onLoadPlan(sp)}
                    className="px-2.5 py-0.5 rounded-full bg-[#111316] text-zinc-300 hover:bg-teal-500 hover:text-zinc-950 transition cursor-pointer"
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 時間軸卡片列表 */}
      <div className="space-y-2.5" data-testid="itinerary-list">
        {plan.stops.length === 0 ? (
          <div className="surface-card p-10 text-center text-xs text-zinc-500">
            目前沒有排定行程，請調整左側範圍或條件後點擊「生成整日行程」。
          </div>
        ) : (
          <>
            {plan.outboundLeg && plan.stops[0] && (
              <div
                data-testid="outbound-leg"
                className="flex items-center gap-2.5 rounded-2xl bg-[#191c21]/90 ring-1 ring-inset ring-white/[0.08] px-4 py-2.5 text-xs text-zinc-300"
              >
                <Navigation className="w-3.5 h-3.5 shrink-0 text-teal-400" />
                <span className="font-medium tabular-nums">
                  出發點 → 第 1 站 · {plan.outboundLeg.modeLabel}{' '}
                  {plan.outboundLeg.distanceKm} km · 約{' '}
                  {plan.outboundLeg.durationMinutes} 分鐘 ·{' '}
                  {plan.outboundLeg.costLabel}
                </span>
              </div>
            )}

            {plan.stops.map((stop, idx) => {
              const catMeta =
                CATEGORY_METAS.find((c) => c.id === stop.poi.categories[0]) ??
                CATEGORY_METAS[0];
              const isFocused = focusedPoiId === stop.poi.id;
              const showRainyBtn = !stop.poi.isIndoor || stop.activeRainyPlanB;
              const backupPoi =
                stop.autoRainyBackupPoi ??
                (stop.poi.rainyBackupId
                  ? allPois.find((p) => p.id === stop.poi.rainyBackupId)
                  : undefined);

              const googleReviewUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                stop.poi.name
              )}${stop.poi.placeId ? `&query_place_id=${stop.poi.placeId}` : ''}`;

              return (
                <React.Fragment key={`${generationKey}-${stop.poi.id}-${idx}`}>
                  {/* 站間交通連接線 */}
                  {stop.transitFromPrev && (
                    <div className="flex items-center gap-2.5 pl-6 py-0.5 text-[11px] text-zinc-500">
                      <div className="w-px h-5 bg-white/15" />
                      <span
                        data-testid={`transit-leg-${idx}`}
                        className={`px-2.5 py-0.5 rounded-full tabular-nums ${
                          stop.transitFromPrev.isLongWalk
                            ? 'bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/25 font-medium'
                            : 'bg-[#22262e] text-zinc-400'
                        }`}
                      >
                        {stop.transitFromPrev.modeLabel} · 約{' '}
                        {stop.transitFromPrev.durationMinutes} 分鐘 (
                        {stop.transitFromPrev.distanceKm} km ·{' '}
                        {stop.transitFromPrev.costLabel})
                      </span>
                    </div>
                  )}

                  {/* 行程卡片 */}
                  <div
                    data-testid={`stop-card-${idx}`}
                    onClick={() => onFocusStop(stop.poi.id)}
                    style={{ animationDelay: `${Math.min(idx * 55, 330)}ms` }}
                    className={`surface-card p-4 transition cursor-pointer animate-stop-enter ${
                      isFocused
                        ? 'ring-2 ring-teal-500/80'
                        : 'hover:ring-1 hover:ring-white/20'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      {/* 編號與上下微調 */}
                      <div className="flex flex-col items-center gap-1.5 shrink-0">
                        <div className="w-7 h-7 rounded-full bg-teal-500 text-zinc-950 text-xs font-bold flex items-center justify-center tabular-nums shadow-xs">
                          {idx + 1}
                        </div>
                        <div
                          className="flex flex-col gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveStop(idx, -1)}
                            title="往前移動"
                            className="p-0.5 rounded-md bg-[#22262e] text-zinc-500 hover:text-zinc-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === plan.stops.length - 1}
                            onClick={() => onMoveStop(idx, 1)}
                            title="往後移動"
                            className="p-0.5 rounded-md bg-[#22262e] text-zinc-500 hover:text-zinc-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2">
                        {/* 時間與標題 */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-teal-400 tabular-nums">
                                {formatMinutes(stop.arrivalMinutes)} –{' '}
                                {formatMinutes(stop.departureMinutes)}
                              </span>
                              <span className="text-[15px] font-bold tracking-tight text-zinc-100">
                                {stop.poi.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {typeof stop.poi.rating === 'number' && (
                                <span
                                  data-testid={`rating-badge-${idx}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-semibold tabular-nums"
                                >
                                  ★ {stop.poi.rating.toFixed(1)}
                                  {typeof stop.poi.reviewCount === 'number' &&
                                    ` (${stop.poi.reviewCount.toLocaleString()})`}
                                </span>
                              )}
                              {stop.isMealSlot && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
                                  <Utensils className="w-2.5 h-2.5" />
                                  用餐時段
                                </span>
                              )}
                              {stop.activeRainyPlanB && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                                  雨天備案
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-[#111316] text-zinc-400 text-[10px] font-medium">
                                {catMeta.label}
                              </span>
                            </div>
                          </div>

                          <span className="text-xs font-semibold text-zinc-300 tabular-nums shrink-0">
                            {stop.poi.avgCostNtd > 0
                              ? `NT$ ${stop.poi.avgCostNtd}`
                              : '免費'}
                          </span>
                        </div>

                        {/* 亮點說明 */}
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {stop.poi.highlight}
                        </p>

                        {/* 底部互動列 */}
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07] text-[11px]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-2 text-zinc-500 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {stop.poi.district}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              · 停留
                              <button
                                type="button"
                                data-testid={`stay-minus-${idx}`}
                                disabled={stop.stayMinutes <= 15}
                                onClick={() => onAdjustStay(stop.poi.id, -15)}
                                className="w-4 h-4 rounded bg-[#111316] hover:bg-[#2b303a] text-zinc-300 disabled:opacity-30 inline-flex items-center justify-center font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <span
                                data-testid={`stay-mins-${idx}`}
                                className="font-semibold text-zinc-200 tabular-nums"
                              >
                                {stop.stayMinutes}
                              </span>
                              <button
                                type="button"
                                data-testid={`stay-plus-${idx}`}
                                disabled={stop.stayMinutes >= 240}
                                onClick={() => onAdjustStay(stop.poi.id, 15)}
                                className="w-4 h-4 rounded bg-[#111316] hover:bg-[#2b303a] text-zinc-300 disabled:opacity-30 inline-flex items-center justify-center font-bold cursor-pointer"
                              >
                                +
                              </button>
                              分
                            </span>
                            <span>· {stop.poi.isIndoor ? '室內' : '戶外'}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              data-testid={`gmaps-review-${idx}`}
                              href={googleReviewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-[#22262e] text-zinc-300 hover:bg-[#2b303a] flex items-center gap-1 transition"
                            >
                              <ExternalLink className="w-3 h-3" />
                              地圖評論
                            </a>

                            <a
                              data-testid={`gcal-stop-${idx}`}
                              href={buildGoogleCalendarStopUrl(stop, config)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-[#22262e] text-zinc-300 hover:bg-[#2b303a] flex items-center gap-1 transition"
                            >
                              <CalendarPlus className="w-3 h-3 text-teal-400" />
                              加日曆
                            </a>

                            {config.transportMode === 'drive' && (
                              <a
                                data-testid={`parking-btn-${idx}`}
                                href={`https://www.google.com/maps/search/停車場/@${stop.poi.lat},${stop.poi.lng},16z`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-teal-500/15 text-teal-300 hover:bg-teal-500/25 flex items-center gap-1 font-medium transition"
                              >
                                找停車場
                              </a>
                            )}

                            {showRainyBtn && (backupPoi || stop.activeRainyPlanB) && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleRainyPlanB(
                                    stop.originalOutdoorPoi ?? stop.poi
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                                  stop.activeRainyPlanB
                                    ? 'bg-sky-500/20 text-sky-300 font-medium'
                                    : 'bg-[#22262e] text-zinc-400 hover:bg-sky-500/20 hover:text-sky-300'
                                }`}
                              >
                                <CloudRain className="w-3 h-3" />
                                {stop.activeRainyPlanB ? '切回原點' : '雨天備案'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onToggleLock(stop.poi.id)}
                              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                                stop.isLocked
                                  ? 'bg-teal-500 text-zinc-950 font-medium'
                                  : 'bg-[#22262e] text-zinc-400 hover:bg-[#2b303a]'
                              }`}
                            >
                              <Pin className="w-3 h-3" />
                              {stop.isLocked ? '已鎖定' : '鎖定'}
                            </button>

                            <button
                              type="button"
                              data-testid={`reroll-btn-${idx}`}
                              onClick={() => onRerollStop(idx)}
                              className="px-2.5 py-1 rounded-lg bg-[#22262e] text-zinc-300 hover:bg-[#2b303a] flex items-center gap-1 transition cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              換一個
                            </button>

                            <button
                              type="button"
                              data-testid={`remove-btn-${idx}`}
                              onClick={() => onRemoveStop(idx)}
                              className="px-2.5 py-1 rounded-lg bg-[#22262e] text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 flex items-center gap-1 transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              移除
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
            {plan.returnLeg && plan.stops.length > 0 && (
              <div
                data-testid="return-leg"
                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs ${
                  plan.returnArrivalMinutes !== undefined &&
                  plan.returnArrivalMinutes > config.endMinutes + 15
                    ? 'bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/25'
                    : 'bg-[#191c21]/95 text-zinc-300 ring-1 ring-inset ring-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Navigation className="w-3.5 h-3.5 shrink-0 text-teal-400" />
                  <span className="font-medium tabular-nums">
                    第 {plan.stops.length} 站 →{' '}
                    {config.returnDestination
                      ? config.returnDestination.label || '自訂終點'
                      : '返回出發點'}{' '}
                    · {plan.returnLeg.modeLabel} {plan.returnLeg.distanceKm} km · 約{' '}
                    {plan.returnLeg.durationMinutes} 分鐘 ·{' '}
                    {plan.returnLeg.costLabel}
                  </span>
                </div>
                {plan.returnArrivalMinutes !== undefined && (
                  <span
                    data-testid="return-arrival-time"
                    className="font-bold tabular-nums px-2.5 py-1 rounded-full bg-teal-500 text-zinc-950"
                  >
                    {config.returnDestination ? '預計抵達終點：' : '預計返抵時間：'}
                    {formatMinutes(plan.returnArrivalMinutes)}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
