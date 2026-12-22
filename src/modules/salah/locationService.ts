/**
 * Offline-First Location Service for Taffarus Salah Engine.
 *
 * Primary: GPS coordinates (enableHighAccuracy: false, timeout: 8000) reverse-resolved
 * purely offline to the nearest bundled Pakistan district/tehsil or international city.
 * Cached in localStorage so prayer times work instantaneously offline.
 */

import {
  CityRecord,
  DEFAULT_PAKISTAN_CITY,
  findNearestOfflineCity,
  formatCityPillLabel,
  searchOfflineCities,
} from './data/pakistanCities';
import { resolveCityTimezone } from './salahTimezone';

export interface ResolvedSalahLocation {
  cityId: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  pillLabel: string; // e.g. "Layyah, PK"
  latitude: number;
  longitude: number;
  timezone: string; // canonical IANA timezone e.g. "Asia/Karachi", "Europe/London"
  source: 'gps' | 'manual' | 'default';
  updatedAt: number;
}

const LOCATION_STORAGE_KEY = 'lawaih_salah_location_v1';

export function cityRecordToLocation(
  city: CityRecord,
  source: 'gps' | 'manual' | 'default',
  overrideCoords?: { lat: number; lng: number }
): ResolvedSalahLocation {
  return {
    cityId: city.id,
    name: city.name,
    region: city.region,
    country: city.country,
    countryCode: city.countryCode,
    pillLabel: formatCityPillLabel(city),
    latitude: overrideCoords ? overrideCoords.lat : city.lat,
    longitude: overrideCoords ? overrideCoords.lng : city.lng,
    timezone: resolveCityTimezone(city),
    source,
    updatedAt: Date.now(),
  };
}

export function getDefaultSalahLocation(): ResolvedSalahLocation {
  return cityRecordToLocation(DEFAULT_PAKISTAN_CITY, 'default');
}

export function loadCachedSalahLocation(): ResolvedSalahLocation | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResolvedSalahLocation>;
    if (
      typeof parsed.latitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.longitude) &&
      typeof parsed.name === 'string' &&
      parsed.name.length > 0
    ) {
      return {
        cityId: parsed.cityId || 'custom',
        name: parsed.name,
        region: parsed.region || '',
        country: parsed.country || 'Pakistan',
        countryCode: parsed.countryCode || 'PK',
        pillLabel: parsed.pillLabel || `${parsed.name}, ${parsed.countryCode || 'PK'}`,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        timezone: resolveCityTimezone({
          id: parsed.cityId,
          countryCode: parsed.countryCode || 'PK',
          timezone: parsed.timezone,
        }),
        source: parsed.source === 'gps' || parsed.source === 'manual' ? parsed.source : 'default',
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedSalahLocation(loc: ResolvedSalahLocation): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Pure offline reverse-resolver for raw GPS coordinates.
 * Maps to the nearest bundled city (Pakistan tehsil/district or global city)
 * while preserving the exact GPS latitude/longitude for astronomical precision.
 */
export function resolveCoordinatesOffline(
  latitude: number,
  longitude: number
): ResolvedSalahLocation {
  const { city, distanceKm } = findNearestOfflineCity(latitude, longitude);
  if (distanceKm <= 160) {
    return cityRecordToLocation(city, 'gps', { lat: latitude, lng: longitude });
  }
  const coordName = `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`;
  return {
    cityId: 'gps-coords',
    name: coordName,
    region: '',
    country: '',
    countryCode: 'GPS',
    pillLabel: coordName,
    latitude,
    longitude,
    timezone: resolveCityTimezone({ id: 'gps-coords', countryCode: 'GPS' }),
    source: 'gps',
    updatedAt: Date.now(),
  };
}

function formatGeolocationError(err: GeolocationPositionError | null | undefined): string {
  if (!err) return 'Unable to determine your location.';
  if (err.code === 1) {
    return 'Location permission denied. Allow location access in your browser or device settings, or pick your city manually.';
  }
  if (err.code === 2) {
    return 'Location signal unavailable. Check GPS / network location services or select your city manually.';
  }
  if (err.code === 3) {
    return 'GPS request timed out. Move near a window, retry, or select your city manually.';
  }
  return err.message || 'Unable to determine your location.';
}

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/**
 * Detect user's location via native Expo/Capacitor Location (when on mobile app)
 * or 2-pass Web Geolocation (high-accuracy -> balanced fallback).
 * Resolves city label 100% offline while preserving exact GPS coordinates.
 */
export async function detectGpsSalahLocation(): Promise<{
  ok: boolean;
  location: ResolvedSalahLocation;
  error?: string;
}> {
  const fallback = loadCachedSalahLocation() ?? getDefaultSalahLocation();

  // 1. Try native Expo Location on Android/iOS builds first
  try {
    const isNative =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    if (isNative) {
      const ExpoLocation = await import('expo-location');
      const perm = await ExpoLocation.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        return {
          ok: false,
          location: fallback,
          error: 'Location permission denied. Enable location access in Android app settings or choose your city manually.',
        };
      }
      const pos = await ExpoLocation.getCurrentPositionAsync({
        accuracy: ExpoLocation.Accuracy.Balanced,
      });
      if (pos?.coords) {
        const loc = resolveCoordinatesOffline(pos.coords.latitude, pos.coords.longitude);
        saveCachedSalahLocation(loc);
        return { ok: true, location: loc };
      }
    }
  } catch {
    // Fall through to browser geolocation
  }

  // 2. Web / Desktop / Fallback Geolocation with 2-pass reliability
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      ok: false,
      location: fallback,
      error: 'GPS requires a secure HTTPS connection. Please pick your city manually.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      // First pass: balanced/fast lookup
      const pos = await getBrowserPosition({
        enableHighAccuracy: false,
        timeout: 12000,
        maximumAge: 60_000,
      });
      const loc = resolveCoordinatesOffline(pos.coords.latitude, pos.coords.longitude);
      saveCachedSalahLocation(loc);
      return { ok: true, location: loc };
    } catch (firstErr) {
      const geoErr = firstErr as GeolocationPositionError;
      if (geoErr?.code === 1) {
        return {
          ok: false,
          location: fallback,
          error: formatGeolocationError(geoErr),
        };
      }
      // Second pass: retry with high accuracy and longer timeout
      try {
        const pos = await getBrowserPosition({
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 300_000,
        });
        const loc = resolveCoordinatesOffline(pos.coords.latitude, pos.coords.longitude);
        saveCachedSalahLocation(loc);
        return { ok: true, location: loc };
      } catch (secondErr) {
        return {
          ok: false,
          location: fallback,
          error: formatGeolocationError(secondErr as GeolocationPositionError),
        };
      }
    }
  }

  return {
    ok: false,
    location: fallback,
    error: 'GPS unavailable on this device. Please select your city manually.',
  };
}

export function selectManualCity(city: CityRecord): ResolvedSalahLocation {
  const loc = cityRecordToLocation(city, 'manual');
  saveCachedSalahLocation(loc);
  return loc;
}

export function searchSalahCities(query: string, limit = 24): CityRecord[] {
  return searchOfflineCities(query, limit);
}
