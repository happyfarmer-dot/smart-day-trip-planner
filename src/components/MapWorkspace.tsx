import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import {
  Circle,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { TAIWAN_CITIES } from '../data/taiwanRegions';
import { getGeoCenter, getRegionLabel, isPoiInGeoFilter } from '../engine/scheduler';
import type { DayPlan, PlannerConfig, POI } from '../types/planner';

interface MapWorkspaceProps {
  config: PlannerConfig;
  allPois: POI[];
  plan: DayPlan;
  focusedPoiId: string | null;
  flyTrigger: number;
  pinMode?: 'none' | 'origin' | 'destination';
  onPinDone?: () => void;
  onUpdateConfig: (updater: (prev: PlannerConfig) => PlannerConfig) => void;
  onSelectPoi: (poiId: string) => void;
  onToggleLock?: (poiId: string) => void;
}

function createCandidateIcon(inRange: boolean) {
  return L.divIcon({
    className: 'custom-poi-dot',
    html: `<div style="
      width: ${inRange ? 12 : 8}px;
      height: ${inRange ? 12 : 8}px;
      border-radius: 9999px;
      background: ${inRange ? '#c2410c' : '#a1a1aa'};
      border: 2px solid #ffffff;
      box-shadow: 0 1px 4px rgba(24,24,27,0.3);
      opacity: ${inRange ? 0.95 : 0.35};
    "></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function createNumberedIcon(num: number, isFocused: boolean) {
  return L.divIcon({
    className: 'custom-stop-badge',
    html: `<div style="
      width: ${isFocused ? 30 : 26}px;
      height: ${isFocused ? 30 : 26}px;
      border-radius: 9999px;
      background: ${isFocused ? '#0f766e' : '#18181b'};
      color: #ffffff;
      font-weight: 700;
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2.5px solid #ffffff;
      box-shadow: 0 3px 10px rgba(24,24,27,0.35);
    ">${num}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

const anchorIcon = L.divIcon({
  className: 'custom-anchor-pin',
  html: `<div style="
    position: relative;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
  ">
    <div style="
      position: absolute;
      width: 24px;
      height: 24px;
      border-radius: 9999px;
      background: rgba(239, 68, 68, 0.28);
    "></div>
    <div style="
      position: relative;
      width: 14px;
      height: 14px;
      border-radius: 9999px;
      background: #ef4444;
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 8px rgba(220,38,38,0.55);
    "></div>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const destIcon = L.divIcon({
  className: 'custom-dest-pin',
  html: `<div style="
    position: relative;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
  ">
    <div style="
      position: absolute;
      width: 24px;
      height: 24px;
      border-radius: 9999px;
      background: rgba(245, 158, 11, 0.3);
    "></div>
    <div style="
      position: relative;
      width: 14px;
      height: 14px;
      border-radius: 4px;
      background: #f59e0b;
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 8px rgba(245,158,11,0.55);
    "></div>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const MapController: React.FC<{
  config: PlannerConfig;
  allPois: POI[];
  focusedPoiId: string | null;
  flyTrigger: number;
  pinMode: 'none' | 'origin' | 'destination';
  onPinOrigin: (lat: number, lng: number) => void;
  onPinDestination: (lat: number, lng: number) => void;
  onUpdateConfig: (updater: (prev: PlannerConfig) => PlannerConfig) => void;
}> = ({
  config,
  allPois,
  focusedPoiId,
  flyTrigger,
  pinMode,
  onPinOrigin,
  onPinDestination,
  onUpdateConfig,
}) => {
  const map = useMap();
  const prevTriggerRef = useRef(flyTrigger);
  const drawnLayerRef = useRef<L.FeatureGroup | null>(null);
  const drawControlRef = useRef<L.Control | null>(null);

  useEffect(() => {
    if (prevTriggerRef.current !== flyTrigger) {
      prevTriggerRef.current = flyTrigger;
      const hub = TAIWAN_CITIES.find((c) => c.id === config.city);
      const center =
        config.geoFilter.mode === 'radius'
          ? config.geoFilter.center
          : hub
            ? { lat: hub.lat, lng: hub.lng }
            : getGeoCenter(config.geoFilter);
      map.flyTo([center.lat, center.lng], 11, { duration: 0.6 });
    }
  }, [flyTrigger, config.city, config.geoFilter, map]);

  useEffect(() => {
    if (!focusedPoiId) return;
    const poi = allPois.find((p) => p.id === focusedPoiId);
    if (poi) {
      map.flyTo([poi.lat, poi.lng], Math.max(map.getZoom(), 14), { duration: 0.5 });
    }
  }, [focusedPoiId, allPois, map]);

  useMapEvents({
    click(e) {
      if (pinMode === 'destination') {
        onPinDestination(e.latlng.lat, e.latlng.lng);
      } else if (pinMode === 'origin' || config.geoFilter.mode === 'radius') {
        onPinOrigin(e.latlng.lat, e.latlng.lng);
      }
    },
  });

  useEffect(() => {
    if (config.geoFilter.mode !== 'polygon') {
      if (drawControlRef.current) {
        map.removeControl(drawControlRef.current);
        drawControlRef.current = null;
      }
      if (drawnLayerRef.current) {
        map.removeLayer(drawnLayerRef.current);
        drawnLayerRef.current = null;
      }
      return;
    }

    const drawnItems = new L.FeatureGroup();
    drawnLayerRef.current = drawnItems;
    map.addLayer(drawnItems);

    if (config.geoFilter.coordinates.length >= 4) {
      const latLngs = config.geoFilter.coordinates.map(
        ([lng, lat]) => [lat, lng] as [number, number]
      );
      const poly = L.polygon(latLngs, {
        color: '#2563eb',
        weight: 2,
        fillOpacity: 0.1,
      });
      drawnItems.addLayer(poly);
    }

    const DrawControl = (
      L.Control as unknown as {
        Draw: new (opts: Record<string, unknown>) => L.Control;
      }
    ).Draw;
    const control = new DrawControl({
      position: 'topright',
      draw: {
        polyline: false,
        circle: false,
        circlemarker: false,
        marker: false,
        polygon: {
          allowIntersection: false,
          shapeOptions: { color: '#2563eb', weight: 2 },
        },
        rectangle: {
          shapeOptions: { color: '#2563eb', weight: 2 },
        },
      },
      edit: {
        featureGroup: drawnItems,
        remove: false,
      },
    });

    drawControlRef.current = control;
    map.addControl(control);

    const extractPolygon = (layer: L.Polygon) => {
      const raw = layer.getLatLngs()[0] as L.LatLng[];
      if (!raw || raw.length < 3) return;
      const coords: [number, number][] = raw.map((ll) => [ll.lng, ll.lat]);
      coords.push(coords[0]);
      onUpdateConfig((prev) => ({
        ...prev,
        geoFilter: { mode: 'polygon', coordinates: coords },
      }));
    };

    const onCreated = (e: L.LeafletEvent & { layer: L.Polygon }) => {
      drawnItems.clearLayers();
      drawnItems.addLayer(e.layer);
      extractPolygon(e.layer);
    };

    const onEdited = (e: L.LeafletEvent & { layers: L.LayerGroup }) => {
      e.layers.eachLayer((layer) => {
        if (layer instanceof L.Polygon) {
          extractPolygon(layer);
        }
      });
    };

    const drawEvents = (
      L as unknown as { Draw: { Event: { CREATED: string; EDITED: string } } }
    ).Draw.Event;
    map.on(drawEvents.CREATED, onCreated as L.LeafletEventHandlerFn);
    map.on(drawEvents.EDITED, onEdited as L.LeafletEventHandlerFn);

    return () => {
      map.off(drawEvents.CREATED, onCreated as L.LeafletEventHandlerFn);
      map.off(drawEvents.EDITED, onEdited as L.LeafletEventHandlerFn);
      map.removeControl(control);
      map.removeLayer(drawnItems);
    };
  }, [config.geoFilter.mode, map, onUpdateConfig]);

  return null;
};

export const MapWorkspace: React.FC<MapWorkspaceProps> = ({
  config,
  allPois,
  plan,
  focusedPoiId,
  flyTrigger,
  pinMode = 'none',
  onPinDone,
  onUpdateConfig,
  onSelectPoi,
  onToggleLock,
}) => {
  const [pinNotice, setPinNotice] = useState<string | null>(null);

  const handlePinOrigin = (lat: number, lng: number) => {
    onUpdateConfig((prev) => ({
      ...prev,
      geoFilter:
        prev.geoFilter.mode === 'radius'
          ? {
              ...prev.geoFilter,
              center: { lat, lng },
            }
          : {
              mode: 'radius',
              center: { lat, lng },
              maxDistanceKm: 30,
              intraZoneDistanceKm: 10,
            },
    }));
    onPinDone?.();
    setPinNotice(`已釘選起始點 (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    setTimeout(() => setPinNotice(null), 2600);
  };

  const handlePinDestination = (lat: number, lng: number) => {
    onUpdateConfig((prev) => ({
      ...prev,
      returnDestination: { lat, lng, label: '自訂終點' },
    }));
    onPinDone?.();
    setPinNotice(`已釘選終點 (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    setTimeout(() => setPinNotice(null), 2600);
  };

  const stopOrderMap = new Map<string, number>();
  plan.stops.forEach((s, idx) => stopOrderMap.set(s.poi.id, idx + 1));

  const routeLatLngs: [number, number][] =
    plan.routeGeometry && plan.routeGeometry.length > 1
      ? plan.routeGeometry
      : plan.stops.map((s) => [s.poi.lat, s.poi.lng]);

  const initialCenterObj = getGeoCenter(config.geoFilter);
  const initialCenter: [number, number] = [
    initialCenterObj.lat,
    initialCenterObj.lng,
  ];
  const regionLabel = getRegionLabel(config.geoFilter);

  return (
    <div
      id="map-section"
      className="surface-card overflow-hidden scroll-mt-16"
    >
      <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            data-testid="map-region-title"
            className="font-bold text-zinc-100 tracking-tight"
          >
            {regionLabel}互動地圖
          </span>
          {plan.isOsrmRouted && (
            <span
              data-testid="osrm-badge"
              className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 ring-1 ring-inset ring-teal-400/25 text-[10px] font-semibold"
            >
              OSRM 真實路網
            </span>
          )}
          {!plan.isOsrmRouted &&
            plan.osrmFallback &&
            config.transportMode !== 'transit' && (
              <span
                data-testid="osrm-fallback-badge"
                className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/25 text-[10px] font-medium"
              >
                直線估算（OSRM 暫時無法連線）
              </span>
            )}
        </div>

        {/* 極簡圖例 */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 border border-white/80 shadow-xs inline-block" />
            出發點（可拖曳）
          </span>
          {config.returnDestination && (
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 border border-white/80 shadow-xs inline-block" />
              終點（可拖曳）
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-full bg-teal-500 text-zinc-950 text-[9px] inline-flex items-center justify-center font-bold">
              1
            </span>
            已排入
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
            候選景點
          </span>
        </div>
      </div>

      <div
        className={`h-[390px] w-full relative ${pinMode !== 'none' ? 'cursor-crosshair' : ''}`}
        data-testid="map-container"
      >
        {pinMode === 'origin' && (
          <div
            data-testid="pin-origin-banner"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[1000] px-3.5 py-1.5 rounded-full bg-red-500/95 text-white text-xs font-semibold shadow-lg backdrop-blur-sm whitespace-nowrap"
          >
            點擊地圖任一位置即可釘選為出發起始點
          </div>
        )}
        {pinMode === 'destination' && (
          <div
            data-testid="pin-dest-banner"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[1000] px-3.5 py-1.5 rounded-full bg-amber-500/95 text-zinc-950 text-xs font-semibold shadow-lg backdrop-blur-sm whitespace-nowrap"
          >
            點擊地圖任一位置即可釘選為行程終點（A 進 B 出）
          </div>
        )}
        {pinNotice && pinMode === 'none' && (
          <div
            data-testid="pin-origin-notice"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[1000] px-3.5 py-1.5 rounded-full bg-[#191c21]/95 text-teal-300 ring-1 ring-teal-400/30 text-xs font-semibold shadow-lg backdrop-blur-sm whitespace-nowrap"
          >
            {pinNotice}
          </div>
        )}

        <MapContainer
          center={initialCenter}
          zoom={12}
          className="h-full w-full z-0"
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapController
            config={config}
            allPois={allPois}
            focusedPoiId={focusedPoiId}
            flyTrigger={flyTrigger}
            pinMode={pinMode}
            onPinOrigin={handlePinOrigin}
            onPinDestination={handlePinDestination}
            onUpdateConfig={onUpdateConfig}
          />

          {/* 距離半徑圈與可拖曳起始點釘選標記 */}
          {config.geoFilter.mode === 'radius' && (
            <>
              <Circle
                center={[
                  config.geoFilter.center.lat,
                  config.geoFilter.center.lng,
                ]}
                radius={config.geoFilter.maxDistanceKm * 1000}
                pathOptions={{
                  color: '#0f766e',
                  weight: 1.5,
                  dashArray: '6 5',
                  fillColor: '#0f766e',
                  fillOpacity: 0.06,
                }}
              />
              <Marker
                position={[
                  config.geoFilter.center.lat,
                  config.geoFilter.center.lng,
                ]}
                icon={anchorIcon}
                draggable={true}
                eventHandlers={{
                  dragend(e) {
                    const marker = e.target as L.Marker;
                    const pos = marker.getLatLng();
                    handlePinOrigin(pos.lat, pos.lng);
                  },
                }}
              >
                <Popup>
                  出發起始點（半徑 {config.geoFilter.maxDistanceKm} km）
                  <br />
                  可直接拖曳此紅點或點擊地圖重新釘選
                </Popup>
              </Marker>
            </>
          )}

          {/* 自訂終點標記（A 進 B 出，可拖曳） */}
          {config.returnDestination && (
            <Marker
              position={[
                config.returnDestination.lat,
                config.returnDestination.lng,
              ]}
              icon={destIcon}
              draggable={true}
              eventHandlers={{
                dragend(e) {
                  const marker = e.target as L.Marker;
                  const pos = marker.getLatLng();
                  handlePinDestination(pos.lat, pos.lng);
                },
              }}
            >
              <Popup>
                行程終點（A 進 B 出）
                <br />
                可直接拖曳此黃色方塊調整終點位置
              </Popup>
            </Marker>
          )}

          {/* 多邊形範圍 */}
          {config.geoFilter.mode === 'polygon' &&
            config.geoFilter.coordinates.length >= 4 && (
              <Polygon
                positions={
                  config.geoFilter.coordinates.map(([lng, lat]) => [
                    lat,
                    lng,
                  ]) as [number, number][]
                }
                pathOptions={{
                  color: '#0f766e',
                  weight: 1.5,
                  fillOpacity: 0.06,
                }}
              />
            )}

          {/* 路線折線 */}
          {routeLatLngs.length > 1 && (
            <Polyline
              positions={routeLatLngs}
              pathOptions={{
                color: '#0f766e',
                weight: 4,
                opacity: 0.88,
              }}
            />
          )}

          {/* 景點標記 */}
          {allPois.map((poi) => {
            const stopOrder = stopOrderMap.get(poi.id);
            const inRange =
              isPoiInGeoFilter(poi, config) &&
              poi.categories.some((c) => config.selectedCategories.includes(c));

            return (
              <Marker
                key={poi.id}
                position={[poi.lat, poi.lng]}
                icon={
                  stopOrder
                    ? createNumberedIcon(stopOrder, focusedPoiId === poi.id)
                    : createCandidateIcon(inRange)
                }
                zIndexOffset={stopOrder ? 500 : inRange ? 100 : 0}
                eventHandlers={{
                  click: () => onSelectPoi(poi.id),
                }}
              >
                <Popup>
                  <div className="text-xs space-y-1 min-w-[175px]">
                    <div className="font-bold text-slate-900">
                      {stopOrder ? `#${stopOrder} ` : ''}
                      {poi.name}
                    </div>
                    <div className="text-slate-600">{poi.highlight}</div>
                    <div className="text-slate-500">
                      建議 {poi.suggestedMinutes} 分 ·{' '}
                      {poi.avgCostNtd > 0 ? `NT$ ${poi.avgCostNtd}` : '免費'}
                    </div>
                    {onToggleLock && (
                      <div className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleLock(poi.id)}
                          className="flex-1 py-1 px-2 rounded bg-blue-600 text-white font-medium hover:bg-blue-700"
                        >
                          {config.lockedPoiIds.includes(poi.id)
                            ? '已設必去'
                            : '＋ 加入必去'}
                        </button>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(poi.name)}${poi.placeId ? `&query_place_id=${poi.placeId}` : ''}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="py-1 px-2 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium"
                        >
                          Google 地圖
                        </a>
                      </div>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
};
