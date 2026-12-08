import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POIS } from '../data/pois';
import type { PlannerConfig } from '../types/planner';
import { buildOsrmUrl, clearOsrmCache, enrichPlanWithOsrm } from './osrm';
import {
  buildGoogleCalendarStopUrl,
  buildGoogleCalendarTripUrl,
  buildGoogleMapsDirUrl,
  buildIcsContent,
  buildItineraryCsv,
  buildMarkdownItinerary,
  decodeTripFromHash,
  encodeTripToHash,
  snapshotToPoi,
} from './export';
import { parseGoogleOpeningHours } from './googlePlaces';
import { parseOsmOpeningHours } from './overpass';
import {
  generateDayPlan,
  optimizeRoute2Opt,
  removeStopFromPlan,
} from './scheduler';

const baseConfig: PlannerConfig = {
  city: 'taichung',
  geoFilter: {
    mode: 'radius',
    center: { lat: 24.155, lng: 120.655 },
    maxDistanceKm: 15,
    intraZoneDistanceKm: 10,
  },
  selectedCategories: ['food', 'art', 'cafe', 'shop'],
  minRating: 4.0,
  minReviews: 50,
  startMinutes: 600, // 10:00
  endMinutes: 1080, // 18:00 (回到出發點的時間)
  pace: 'balanced',
  transportMode: 'drive',
  budgetNtd: 2000,
  budgetTendency: 'balanced',
  dayOfWeek: 6,
  lockedPoiIds: [],
  excludedPoiIds: [],
  rainySwaps: {},
};

describe('OSRM Routing & Return-Time Reservation', () => {
  beforeEach(() => {
    clearOsrmCache();
  });

  it('builds OSRM URLs for drive/scooter/walk and returns null for transit', () => {
    const pts = [
      { lat: 24.155, lng: 120.655 },
      { lat: 24.162, lng: 120.640 },
    ];
    expect(buildOsrmUrl(pts, 'drive')).toContain('router.project-osrm.org/route/v1/driving/');
    expect(buildOsrmUrl(pts, 'scooter')).toContain('router.project-osrm.org/route/v1/driving/');
    expect(buildOsrmUrl(pts, 'walk')).toContain('routed-foot/route/v1/foot/');
    expect(buildOsrmUrl(pts, 'transit')).toBeNull();
  });

  it('reserves return travel time in generateDayPlan so returnArrivalMinutes fits endMinutes', () => {
    const plan = generateDayPlan(POIS, baseConfig);
    expect(plan.stops.length).toBeGreaterThanOrEqual(2);
    expect(plan.returnLeg).toBeDefined();
    expect(plan.returnArrivalMinutes).toBeDefined();
    expect(plan.returnArrivalMinutes!).toBeLessThanOrEqual(baseConfig.endMinutes + 15);
  });

  it('enriches plan with real OSRM durations, distances, returnArrivalMinutes, and polyline geometry', async () => {
    const plan = generateDayPlan(POIS, baseConfig);
    const numLegs = plan.stops.length + 1; // outbound + (stops-1) + return

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [
          {
            legs: Array.from({ length: numLegs }, () => ({
              distance: 5200, // 5.2 km
              duration: 720, // 12 min
            })),
            geometry: {
              coordinates: [
                [120.655, 24.155],
                [120.650, 24.158],
                [120.640, 24.162],
              ],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const enriched = await enrichPlanWithOsrm(plan, baseConfig, mockFetch);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(enriched.isOsrmRouted).toBe(true);
    expect(enriched.routeGeometry).toEqual([
      [24.155, 120.655],
      [24.158, 120.650],
      [24.162, 120.640],
    ]);
    expect(enriched.outboundLeg?.isOsrm).toBe(true);
    expect(enriched.outboundLeg?.distanceKm).toBe(5.2);
    expect(enriched.outboundLeg?.durationMinutes).toBe(16); // 12 + 4 drive buffer
    expect(enriched.returnLeg?.isOsrm).toBe(true);
    expect(enriched.returnArrivalMinutes).toBe(
      enriched.stops[enriched.stops.length - 1].departureMinutes +
        enriched.returnLeg!.durationMinutes
    );
  });

  it('falls back to 1.3x estimation and sets osrmFallback flag when OSRM fails', async () => {
    const plan = generateDayPlan(POIS, baseConfig);
    const failingFetch = vi.fn().mockRejectedValue(new Error('network error')) as unknown as typeof fetch;

    const result = await enrichPlanWithOsrm(plan, baseConfig, failingFetch);
    expect(result.isOsrmRouted).toBe(false);
    expect(result.osrmFallback).toBe(true);
    expect(result.routeGeometry).toBeUndefined();
    expect(result.stops.length).toBe(plan.stops.length);
  });

  it('does not call OSRM for transit mode (keeps single average speed)', async () => {
    const transitConfig: PlannerConfig = { ...baseConfig, transportMode: 'transit' };
    const plan = generateDayPlan(POIS, transitConfig);
    const mockFetch = vi.fn() as unknown as typeof fetch;

    const result = await enrichPlanWithOsrm(plan, transitConfig, mockFetch);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(result).toBe(plan);
  });

  it('fills a long day (10:00 -> 23:00, 60km) instead of returning at 15:xx', () => {
    const longDayConfig: PlannerConfig = {
      ...baseConfig,
      geoFilter: {
        mode: 'radius',
        center: { lat: 24.155, lng: 120.655 },
        maxDistanceKm: 60,
        intraZoneDistanceKm: 10,
      },
      selectedCategories: ['nature', 'food', 'cafe', 'art', 'shop', 'heritage'],
      startMinutes: 600, // 10:00
      endMinutes: 1380, // 23:00
      transportMode: 'scooter',
    };
    const plan = generateDayPlan(POIS, longDayConfig);
    expect(plan.stops.length).toBeGreaterThanOrEqual(5);
    expect(plan.returnArrivalMinutes).toBeDefined();
    expect(plan.returnArrivalMinutes!).toBeGreaterThanOrEqual(1140); // >= 19:00
    expect(plan.returnArrivalMinutes!).toBeLessThanOrEqual(1395); // <= 23:15
  });

  it('does not artificially inflate POI avgCostNtd when totalCostNtd is below budget', () => {
    const budgetConfig: PlannerConfig = {
      ...baseConfig,
      budgetNtd: 5000,
    };
    const plan = generateDayPlan(POIS, budgetConfig);
    for (const stop of plan.stops) {
      const original = POIS.find((p) => p.id === stop.poi.id);
      if (original) {
        expect(stop.poi.avgCostNtd).toBe(original.avgCostNtd);
      }
    }
    expect(plan.isOverBudget).toBe(false);
  });

  it('builds Google Calendar URLs, ICS weekday date, and UTF-8 CSV for Google Sheets', () => {
    const plan = generateDayPlan(POIS, baseConfig);
    const tripCalUrl = buildGoogleCalendarTripUrl(plan, baseConfig);
    const stopCalUrl = buildGoogleCalendarStopUrl(plan.stops[0], baseConfig);
    const csv = buildItineraryCsv(plan, baseConfig);
    const ics = buildIcsContent(plan, baseConfig);

    expect(tripCalUrl).toContain('https://calendar.google.com/calendar/render?');
    expect(tripCalUrl).toContain('action=TEMPLATE');
    expect(stopCalUrl).toContain('https://calendar.google.com/calendar/render?');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('景點名稱');
    expect(csv).toContain('返回出發點');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
  });

  it('preserves dynamic POI snapshots in share URL hash and restores them cleanly', () => {
    const dynamicPoi = {
      ...POIS[0],
      id: 'osm-node-999999',
      name: '花蓮秘密咖啡館',
      district: '花蓮市',
      lat: 23.987,
      lng: 121.601,
      avgCostNtd: 220,
    };
    const hualienConfig: PlannerConfig = { ...baseConfig, city: 'hualien' };
    const plan = generateDayPlan([dynamicPoi, ...POIS], {
      ...hualienConfig,
      geoFilter: {
        mode: 'radius',
        center: { lat: 23.987, lng: 121.601 },
        maxDistanceKm: 15,
        intraZoneDistanceKm: 10,
      },
      lockedPoiIds: [dynamicPoi.id],
    });

    const hash = encodeTripToHash(hualienConfig, plan);
    const decoded = decodeTripFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded!.stopSnapshots?.length).toBe(plan.stops.length);
    const restored = snapshotToPoi(decoded!.stopSnapshots![0], 'hualien');
    expect(restored.name).toBe(plan.stops[0].poi.name);
    expect(restored.lat).toBe(plan.stops[0].poi.lat);
  });

  it('parses OSM opening_hours and Google regularOpeningHours accurately', () => {
    expect(parseOsmOpeningHours('24/7')).toEqual({
      openMinutes: 0,
      closeMinutes: 1440,
      closedDays: [],
    });
    const osmMoFr = parseOsmOpeningHours('Mo-Fr 10:00-18:00');
    expect(osmMoFr.openMinutes).toBe(600);
    expect(osmMoFr.closeMinutes).toBe(1080);
    expect(osmMoFr.closedDays).toEqual([0, 6]);

    const osmTuOff = parseOsmOpeningHours('11:00-21:00; Tu off');
    expect(osmTuOff.openMinutes).toBe(660);
    expect(osmTuOff.closeMinutes).toBe(1260);
    expect(osmTuOff.closedDays).toContain(2);

    const gHours = parseGoogleOpeningHours({
      periods: [
        { open: { day: 1, hour: 9, minute: 30 }, close: { day: 1, hour: 17, minute: 30 } },
        { open: { day: 2, hour: 9, minute: 30 }, close: { day: 2, hour: 17, minute: 30 } },
      ],
    });
    expect(gHours.openMinutes).toBe(570);
    expect(gHours.closeMinutes).toBe(1050);
    expect(gHours.closedDays).toEqual([0, 3, 4, 5, 6]);
  });

  it('optimizes 2-opt route starting from nearest stop to startCoord and considering endCoord', () => {
    const start = { lat: 24.0, lng: 120.0 };
    const end = { lat: 24.0, lng: 120.5 };
    const far = { ...POIS[0], id: 'p-far', lat: 24.0, lng: 120.4 };
    const mid = { ...POIS[1], id: 'p-mid', lat: 24.0, lng: 120.2 };
    const near = { ...POIS[2], id: 'p-near', lat: 24.0, lng: 120.05 };

    const ordered = optimizeRoute2Opt([far, mid, near], start, end);
    expect(ordered.map((p) => p.id)).toEqual(['p-near', 'p-mid', 'p-far']);
  });

  it('uses actual 22-city name in Markdown export, supports removeStopFromPlan, and A->B returnDestination', () => {
    const kaohsiungDest = { lat: 22.631, lng: 120.302, label: '高雄車站' };
    const khConfig: PlannerConfig = {
      ...baseConfig,
      city: 'kaohsiung',
      returnDestination: kaohsiungDest,
    };
    const plan = generateDayPlan(POIS, khConfig);
    const md = buildMarkdownItinerary(plan, khConfig);
    expect(md).toContain('高雄市');
    expect(md).toContain('高雄車站');

    const dirUrl = buildGoogleMapsDirUrl(plan.stops, khConfig);
    expect(dirUrl).toContain('travelmode=driving');
    expect(dirUrl).toContain(`destination=${encodeURIComponent('22.631,120.302')}`);

    const initialLen = plan.stops.length;
    const removedId = plan.stops[0].poi.id;
    const { nextConfig, nextPlan } = removeStopFromPlan(plan, 0, POIS, khConfig);
    expect(nextPlan.stops.length).toBe(initialLen - 1);
    expect(nextConfig.excludedPoiIds).toContain(removedId);
  });
});
