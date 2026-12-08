import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, KeyRound, Map as MapIcon, X } from 'lucide-react';
import { FilterSidebar } from './components/FilterSidebar';
import {
  ItineraryTimeline,
  type SavedPlanSlot,
} from './components/ItineraryTimeline';
import { MapWorkspace } from './components/MapWorkspace';
import { UserGuideModal } from './components/UserGuideModal';
import { POIS } from './data/pois';
import {
  decodeTripFromHash,
  snapshotToPoi,
  toPoiSnapshot,
} from './engine/export';
import {
  fetchGooglePlacesPois,
  getSavedGoogleMapsApiKey,
  saveGoogleMapsApiKey,
} from './engine/googlePlaces';
import { fetchLiveMapPois } from './engine/overpass';
import { enrichPlanWithOsrm } from './engine/osrm';
import {
  filterEligiblePois,
  findNearestRainyBackup,
  generateDayPlan,
  moveStopInPlan,
  recalculatePlanStops,
  removeStopFromPlan,
  rerollSingleStop,
} from './engine/scheduler';
import type { TaiwanCityHub } from './data/taiwanRegions';
import type { PlannerConfig, POI, TransportMode } from './types/planner';

const INITIAL_CONFIG: PlannerConfig = {
  city: 'taichung',
  geoFilter: {
    mode: 'radius',
    center: { lat: 24.155, lng: 120.655 },
    maxDistanceKm: 30,
    intraZoneDistanceKm: 10,
  },
  selectedCategories: ['food', 'art', 'cafe', 'shop'],
  minRating: 4.0,
  minReviews: 50,
  startMinutes: 600, // 10:00
  endMinutes: 1200, // 20:00
  pace: 'balanced',
  transportMode: 'scooter',
  budgetNtd: 1500,
  budgetTendency: 'balanced',
  dayOfWeek: 6, // Saturday
  lockedPoiIds: [],
  excludedPoiIds: [],
  rainySwaps: {},
};

function mergePoiLists(base: POI[], extra: POI[]): POI[] {
  const seen = new Set(base.map((p) => p.name.trim().toLowerCase()));
  const merged = [...base];
  for (const lp of extra) {
    const key = lp.name.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(lp);
    }
  }
  return merged;
}

export function App() {
  const [config, setConfig] = useState<PlannerConfig>(INITIAL_CONFIG);
  const [livePois, setLivePois] = useState<POI[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFetchingMap, setIsFetchingMap] = useState(false);
  const [mapDbStatus, setMapDbStatus] = useState<string | null>(null);
  const [focusedPoiId, setFocusedPoiId] = useState<string | null>(null);
  const [flyTrigger, setFlyTrigger] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [mobileTarget, setMobileTarget] = useState<'map' | 'itinerary'>('map');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationKey, setGenerationKey] = useState(0);
  const [pinMode, setPinMode] = useState<'none' | 'origin' | 'destination'>('none');
  const [showGuideModal, setShowGuideModal] = useState(false);

  const [gmapsKey, setGmapsKey] = useState(() => getSavedGoogleMapsApiKey());
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyDraft, setKeyDraft] = useState(() => getSavedGoogleMapsApiKey());

  const [savedPlans, setSavedPlans] = useState<SavedPlanSlot[]>(() => {
    try {
      const raw = localStorage.getItem('smart_trip_saved_plans_v1');
      return raw ? (JSON.parse(raw) as SavedPlanSlot[]) : [];
    } catch {
      return [];
    }
  });

  const allPois = useMemo(() => mergePoiLists(POIS, livePois), [livePois]);
  const [plan, setPlan] = useState(() => generateDayPlan(POIS, INITIAL_CONFIG));

  useEffect(() => {
    const shared = decodeTripFromHash(window.location.hash);
    if (!shared) return;
    const restoredConfig: PlannerConfig = {
      ...INITIAL_CONFIG,
      city: shared.city,
      geoFilter: shared.geoFilter,
      transportMode: shared.transportMode,
      startMinutes: shared.startMinutes,
      endMinutes: shared.endMinutes,
      budgetNtd: shared.budgetNtd,
      stayOverrides: shared.stayOverrides,
      returnDestination: shared.returnDestination,
    };
    setConfig(restoredConfig);
    setFlyTrigger((n) => n + 1);

    const snapshotMap = new Map(
      (shared.stopSnapshots ?? []).map((snap) => [snap.id, snapshotToPoi(snap, shared.city)])
    );
    const extraFromSnapshots: POI[] = [];
    const matchedPois: POI[] = [];

    for (const id of shared.stopIds) {
      const found = POIS.find((p) => p.id === id);
      if (found) {
        matchedPois.push(found);
      } else {
        const restored = snapshotMap.get(id);
        if (restored) {
          matchedPois.push(restored);
          extraFromSnapshots.push(restored);
        }
      }
    }

    if (extraFromSnapshots.length > 0) {
      setLivePois((prev) => mergePoiLists(prev, extraFromSnapshots));
    }

    const poolForRecalc = mergePoiLists(POIS, extraFromSnapshots);
    const matchedStops = matchedPois.map((poi) => ({
      poi,
      arrivalMinutes: 0,
      departureMinutes: 0,
      stayMinutes: 60,
      isLocked: false,
      isMealSlot: false,
    }));
    if (matchedStops.length > 0) {
      setPlan(
        recalculatePlanStops(matchedStops, matchedStops.length, restoredConfig, poolForRecalc)
      );
    }
  }, []);

  const eligibleCount = useMemo(
    () => filterEligiblePois(allPois, config).length,
    [allPois, config]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allPois
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.highlight.toLowerCase().includes(q) ||
          p.district.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [allPois, searchQuery]);

  const handleFetchLiveMapDb = useCallback(
    async (keyword?: string, silent = false) => {
      setIsFetchingMap(true);
      if (!silent) setMapDbStatus(null);
      try {
        const useGoogle = Boolean(gmapsKey.trim());
        const fetched = useGoogle
          ? await fetchGooglePlacesPois(
              gmapsKey,
              config.geoFilter,
              config.city,
              keyword
            )
          : await fetchLiveMapPois(config.geoFilter, config.city, keyword);

        setLivePois((prev) => {
          const byId = new Map(prev.map((p) => [p.id, p]));
          fetched.forEach((p) => byId.set(p.id, p));
          return Array.from(byId.values());
        });

        const sourceLabel = useGoogle
          ? 'Google Maps Places'
          : 'OpenStreetMap 地圖資料庫';
        setMapDbStatus(
          fetched.length > 0
            ? `已從 ${sourceLabel} 同步 ${fetched.length} 筆景點與店家至候選池。`
            : '此範圍內未找到更多符合條件的地圖資料。'
        );
      } catch (err) {
        const gmapsErrMsg =
          err instanceof Error ? err.message : 'Google Maps API 查詢失敗';
        try {
          const fallback = await fetchLiveMapPois(
            config.geoFilter,
            config.city,
            keyword
          );
          setLivePois((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            fallback.forEach((p) => byId.set(p.id, p));
            return Array.from(byId.values());
          });
          setMapDbStatus(
            `${gmapsErrMsg}（已自動切換 OpenStreetMap 同步 ${fallback.length} 筆景點）`
          );
        } catch {
          if (!silent) setMapDbStatus(gmapsErrMsg);
        }
      } finally {
        setIsFetchingMap(false);
      }
    },
    [gmapsKey, config.geoFilter, config.city]
  );

  // 800ms Debounce auto-sync when anchor, radius, polygon, or city changes
  useEffect(() => {
    const timer = setTimeout(() => {
      handleFetchLiveMapDb(undefined, true);
    }, 800);
    return () => clearTimeout(timer);
  }, [config.city, config.geoFilter, handleFetchLiveMapDb]);

  // OSRM real-road routing enrichment for drive / scooter / walk (transit keeps single avg speed)
  const osrmRouteKey = useMemo(() => {
    if (config.transportMode === 'transit' || plan.stops.length === 0) return '';
    const stopsSig = plan.stops
      .map((s) => `${s.poi.id}:${s.stayMinutes}`)
      .join('|');
    const geoSig =
      config.geoFilter.mode === 'radius'
        ? `r:${config.geoFilter.center.lat.toFixed(4)},${config.geoFilter.center.lng.toFixed(4)}`
        : `p:${config.geoFilter.coordinates.length}`;
    const destSig = config.returnDestination
      ? `d:${config.returnDestination.lat.toFixed(4)},${config.returnDestination.lng.toFixed(4)}`
      : 'd:same';
    return `${config.transportMode}|${config.startMinutes}|${config.endMinutes}|${geoSig}|${destSig}|${stopsSig}`;
  }, [
    config.transportMode,
    config.startMinutes,
    config.endMinutes,
    config.geoFilter,
    config.returnDestination,
    plan.stops,
  ]);

  useEffect(() => {
    if (!osrmRouteKey || plan.isOsrmRouted || plan.osrmFallback) return;
    let cancelled = false;
    enrichPlanWithOsrm(plan, config).then((enriched) => {
      if (!cancelled && (enriched.isOsrmRouted || enriched.osrmFallback)) {
        setPlan(enriched);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [osrmRouteKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerate = () => {
    setIsGenerating(true);
    const cleaned: PlannerConfig = {
      ...config,
      excludedPoiIds: [],
      rainySwaps: {},
      stayOverrides: undefined,
    };
    setConfig(cleaned);
    setPlan(generateDayPlan(allPois, cleaned));
    setGenerationKey((k) => k + 1);

    setTimeout(() => {
      setIsGenerating(false);
      setToastMsg('已為您編排全新行程');
      setTimeout(() => setToastMsg(null), 2200);
      if (window.innerWidth < 1024) {
        document
          .getElementById('itinerary-section')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 380);
  };

  const handleTransportChange = (mode: TransportMode) => {
    const nextConfig: PlannerConfig = { ...config, transportMode: mode };
    setConfig(nextConfig);
    setPlan((prev) =>
      prev.stops.length > 0
        ? recalculatePlanStops(prev.stops, prev.eligibleCount, nextConfig, allPois)
        : generateDayPlan(allPois, nextConfig)
    );
  };

  const handleToggleLock = (poiId: string) => {
    const isLocked = config.lockedPoiIds.includes(poiId);
    const nextConfig: PlannerConfig = {
      ...config,
      lockedPoiIds: isLocked
        ? config.lockedPoiIds.filter((id) => id !== poiId)
        : [...config.lockedPoiIds, poiId],
    };
    setConfig(nextConfig);
    setPlan(generateDayPlan(allPois, nextConfig));
  };

  const handleRerollStop = (index: number) => {
    const { nextConfig, nextPlan, message } = rerollSingleStop(
      plan,
      index,
      allPois,
      config
    );
    if (message) {
      setToastMsg(message);
      setTimeout(() => setToastMsg(null), 3000);
      return;
    }
    setConfig(nextConfig);
    setPlan(nextPlan);
  };

  const handleMoveStop = (index: number, direction: -1 | 1) => {
    setPlan((prev) => moveStopInPlan(prev, index, direction, config, allPois));
  };

  const handleRemoveStop = (index: number) => {
    const { nextConfig, nextPlan } = removeStopFromPlan(
      plan,
      index,
      allPois,
      config
    );
    setConfig(nextConfig);
    setPlan(nextPlan);
    setToastMsg('已移除該站並重新計算時間軸');
    setTimeout(() => setToastMsg(null), 2200);
  };

  const handleCityPreset = (hub: TaiwanCityHub) => {
    const center = { lat: hub.lat, lng: hub.lng };
    const nextConfig: PlannerConfig = {
      ...config,
      city: hub.id,
      geoFilter: {
        mode: 'radius',
        center,
        maxDistanceKm:
          config.geoFilter.mode === 'radius'
            ? config.geoFilter.maxDistanceKm
            : 30,
        intraZoneDistanceKm:
          config.geoFilter.mode === 'radius'
            ? config.geoFilter.intraZoneDistanceKm
            : 10,
      },
      returnDestination: undefined,
      lockedPoiIds: [],
      excludedPoiIds: [],
      rainySwaps: {},
    };
    setConfig(nextConfig);
    setFlyTrigger((n) => n + 1);
    setPlan(generateDayPlan(allPois, nextConfig));
  };

  const handleAdjustStay = (poiId: string, deltaMinutes: number) => {
    const currentStop = plan.stops.find((s) => s.poi.id === poiId);
    const currentStay = currentStop?.stayMinutes ?? 60;
    const nextStay = Math.min(240, Math.max(15, currentStay + deltaMinutes));
    const nextConfig: PlannerConfig = {
      ...config,
      stayOverrides: {
        ...(config.stayOverrides ?? {}),
        [poiId]: nextStay,
      },
    };
    setConfig(nextConfig);
    setPlan((prev) =>
      recalculatePlanStops(prev.stops, prev.eligibleCount, nextConfig, allPois)
    );
  };

  const handleSavePlan = () => {
    const slot: SavedPlanSlot = {
      id: `plan-${Date.now()}`,
      label: `方案 ${savedPlans.length + 1} (${plan.stops.length}站)`,
      savedAt: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
      config,
      stopIds: plan.stops.map((s) => s.poi.id),
      stopSnapshots: plan.stops.map((s) => toPoiSnapshot(s.poi)),
    };
    const next = [...savedPlans.slice(-4), slot];
    setSavedPlans(next);
    try {
      localStorage.setItem('smart_trip_saved_plans_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
    setToastMsg(`已儲存「${slot.label}」`);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const handleLoadPlan = (slot: SavedPlanSlot) => {
    setConfig(slot.config);
    setFlyTrigger((n) => n + 1);
    const snapshotMap = new Map(
      (slot.stopSnapshots ?? []).map((snap) => [snap.id, snapshotToPoi(snap, slot.config.city)])
    );
    const extraFromSnapshots: POI[] = [];
    const matchedPois: POI[] = [];

    for (const id of slot.stopIds) {
      const found = allPois.find((p) => p.id === id);
      if (found) {
        matchedPois.push(found);
      } else {
        const restored = snapshotMap.get(id);
        if (restored) {
          matchedPois.push(restored);
          extraFromSnapshots.push(restored);
        }
      }
    }

    if (extraFromSnapshots.length > 0) {
      setLivePois((prev) => mergePoiLists(prev, extraFromSnapshots));
    }

    const poolForRecalc = mergePoiLists(allPois, extraFromSnapshots);
    const matchedStops = matchedPois.map((poi) => ({
      poi,
      arrivalMinutes: 0,
      departureMinutes: 0,
      stayMinutes: 60,
      isLocked: false,
      isMealSlot: false,
    }));
    if (matchedStops.length > 0) {
      setPlan(
        recalculatePlanStops(matchedStops, matchedStops.length, slot.config, poolForRecalc)
      );
    } else {
      setPlan(generateDayPlan(poolForRecalc, slot.config));
    }
    setToastMsg(`已切換至「${slot.label}」`);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const handleToggleRainyPlanB = (originalPoi: POI) => {
    const nextSwaps = { ...config.rainySwaps };
    if (nextSwaps[originalPoi.id]) {
      delete nextSwaps[originalPoi.id];
    } else {
      const backup = findNearestRainyBackup(originalPoi, allPois);
      if (backup) nextSwaps[originalPoi.id] = backup.id;
    }
    const nextConfig: PlannerConfig = {
      ...config,
      rainySwaps: nextSwaps,
    };
    setConfig(nextConfig);
    setPlan(generateDayPlan(allPois, nextConfig));
  };

  const handleSaveGmapsKey = () => {
    saveGoogleMapsApiKey(keyDraft);
    setGmapsKey(keyDraft.trim());
    setShowKeyModal(false);
    setLivePois([]);
  };

  const handleMobileFloatingScroll = () => {
    const targetId = mobileTarget === 'map' ? 'map-section' : 'itinerary-section';
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    const itinEl = document.getElementById('itinerary-section');
    if (!itinEl || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          setMobileTarget('map');
        } else {
          setMobileTarget('itinerary');
        }
      },
      { threshold: 0.15 }
    );
    obs.observe(itinEl);
    return () => obs.disconnect();
  }, [plan.stops.length]);

  return (
    <div className="min-h-screen bg-[#111316] text-zinc-100 flex flex-col">
      {/* Top Navbar — Single-row frosted dark header */}
      <header className="bg-[#16191e]/85 backdrop-blur-md border-b border-white/[0.07] px-4 sm:px-6 py-3 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-teal-500 text-zinc-950 flex items-center justify-center shadow-xs shrink-0">
              <MapIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-[15px] font-bold tracking-tight text-zinc-100 truncate">
                智慧旅程安排系統
                <span className="hidden sm:inline font-medium text-zinc-500 ml-1.5">
                  Smart Day-Trip Planner
                </span>
              </h1>
              <p className="text-[11px] text-zinc-400 hidden md:block">
                空間圈選自動同步 · OSRM 真實路網 · 回程車程預留 · 多點導航匯出
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              data-testid="poi-pool-badge"
              className="text-[11px] text-zinc-400 hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] ring-1 ring-inset ring-white/[0.08] tabular-nums"
            >
              <span>候選庫 {allPois.length} 筆</span>
              {livePois.length > 0 && (
                <span className="text-teal-400 font-semibold">
                  （含地圖同步 {livePois.length} 筆）
                </span>
              )}
            </span>
            <button
              type="button"
              data-testid="open-guide-btn"
              onClick={() => setShowGuideModal(true)}
              className="px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 bg-white/[0.07] text-zinc-200 hover:bg-white/[0.12] transition cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-teal-400" />
              <span className="hidden sm:inline">使用說明</span>
              <span className="sm:hidden">說明</span>
            </button>
            <button
              type="button"
              onClick={() => setShowKeyModal((v) => !v)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                gmapsKey
                  ? 'bg-teal-500/15 text-teal-300 ring-1 ring-inset ring-teal-400/25 hover:bg-teal-500/25'
                  : 'bg-white/[0.07] text-zinc-200 hover:bg-white/[0.12]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {gmapsKey ? 'Google Maps API 已啟用' : '連接 Google Maps API'}
              </span>
              <span className="sm:hidden">
                {gmapsKey ? 'API 已啟用' : '連接 API'}
              </span>
            </button>
          </div>
        </div>

        {/* Google Maps API Key 設定面板 */}
        {showKeyModal && (
          <div className="max-w-[1440px] mx-auto mt-3 p-3 rounded-xl border border-white/[0.08] bg-[#191c21] flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-zinc-300">
              Google Maps API 金鑰
            </span>
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="貼上 AIza... 開頭的 API 金鑰（僅存於瀏覽器 localStorage）"
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-white/10 bg-[#111316] text-zinc-100 placeholder:text-zinc-500 text-xs focus:outline-none focus:border-teal-400"
            />
            <button
              type="button"
              onClick={handleSaveGmapsKey}
              className="px-3.5 py-1.5 rounded-lg bg-teal-500 text-zinc-950 font-semibold hover:bg-teal-400 transition cursor-pointer"
            >
              儲存並切換資料源
            </button>
            <button
              type="button"
              onClick={() => {
                setShowKeyModal(false);
                setShowGuideModal(true);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] text-teal-300 hover:bg-white/[0.1] font-medium transition cursor-pointer"
            >
              如何取得金鑰？
            </button>
            <button
              type="button"
              onClick={() => setShowKeyModal(false)}
              className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-24 md:pb-8">
        {/* Left Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3">
          <FilterSidebar
            config={config}
            eligibleCount={eligibleCount}
            searchQuery={searchQuery}
            searchResults={searchResults}
            isFetchingMap={isFetchingMap}
            isGenerating={isGenerating}
            pinMode={pinMode}
            mapDbStatus={mapDbStatus}
            onSearchQueryChange={setSearchQuery}
            onSearchSubmit={(kw) => handleFetchLiveMapDb(kw)}
            onFocusPoi={(id) => setFocusedPoiId(id)}
            onToggleLock={handleToggleLock}
            onChangePinMode={(mode) => {
              setPinMode(mode);
              if (mode !== 'none') {
                document
                  .getElementById('map-section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
            onCityPreset={handleCityPreset}
            onChange={setConfig}
            onTransportChange={handleTransportChange}
            onGenerate={handleGenerate}
          />
        </aside>

        {/* Right Area: Map + Timeline */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-6">
          <MapWorkspace
            config={config}
            allPois={allPois}
            plan={plan}
            focusedPoiId={focusedPoiId}
            flyTrigger={flyTrigger}
            pinMode={pinMode}
            onPinDone={() => setPinMode('none')}
            onUpdateConfig={setConfig}
            onSelectPoi={(id) => setFocusedPoiId(id)}
            onToggleLock={handleToggleLock}
          />

          <ItineraryTimeline
            plan={plan}
            config={config}
            allPois={allPois}
            focusedPoiId={focusedPoiId}
            generationKey={generationKey}
            savedPlans={savedPlans}
            onFocusStop={(id) => setFocusedPoiId(id)}
            onToggleLock={handleToggleLock}
            onRerollStop={handleRerollStop}
            onRemoveStop={handleRemoveStop}
            onMoveStop={handleMoveStop}
            onAdjustStay={handleAdjustStay}
            onToggleRainyPlanB={handleToggleRainyPlanB}
            onSavePlan={handleSavePlan}
            onLoadPlan={handleLoadPlan}
          />
        </div>
      </main>

      {/* 使用說明書與 Google Maps API 教學彈窗 */}
      <UserGuideModal
        isOpen={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        onOpenApiModal={() => setShowKeyModal(true)}
      />

      {/* Toast 提示 */}
      {toastMsg && (
        <div
          data-testid="toast-msg"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-teal-500 text-zinc-950 text-xs font-semibold shadow-xl"
        >
          {toastMsg}
        </div>
      )}

      {/* 手機版懸浮快速切換按鈕 */}
      {plan.stops.length > 0 && (
        <button
          type="button"
          data-testid="mobile-float-toggle"
          onClick={handleMobileFloatingScroll}
          className="md:hidden fixed bottom-5 right-4 z-40 px-4 py-2.5 rounded-full bg-[#22262e]/95 backdrop-blur-md text-zinc-100 text-xs font-semibold shadow-xl ring-1 ring-white/15 active:scale-95 transition"
        >
          {mobileTarget === 'map' ? '檢視地圖' : '檢視行程'}
        </button>
      )}
    </div>
  );
}

export default App;
