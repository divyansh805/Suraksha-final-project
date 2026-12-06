import type { DisasterType } from '../types/suraksha';

export type SupportedCountryCode = 'IN';

export interface CountrySourceAdapterDescriptor {
  id: string;
  name: string;
  authority: string;
  activeInCurrentPhase: boolean;
  note: string;
}

export interface CountryConfig {
  code: SupportedCountryCode;
  name: string;
  enabled: boolean;
  defaultCenter: { lat: number; lng: number };
  defaultZoom: number;
  boundingBox: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  placesRegionCode: string;
  locale: string;
  supportedLanguages: Array<{ code: string; label: string }>;
  helplines: Array<{ number: string; label: string; scope: string }>;
  administrativeUnitLabel: string;
  sourceAdapters: CountrySourceAdapterDescriptor[];
  scopeNote: string;
}

export const INDIA_CONFIG: CountryConfig = {
  code: 'IN',
  name: 'India',
  enabled: true,
  defaultCenter: { lat: 22.5937, lng: 78.9629 },
  defaultZoom: 5,
  boundingBox: { minLat: 6.0, maxLat: 38.5, minLng: 68.0, maxLng: 98.5 },
  placesRegionCode: 'in',
  locale: 'en-IN',
  supportedLanguages: [
    { code: 'en', label: 'English' },
    { code: 'hi', label: 'हिन्दी' },
  ],
  helplines: [
    { number: '112', label: 'ERSS National Emergency', scope: 'Police, Fire & Medical' },
    { number: '108', label: 'Emergency Medical Ambulance', scope: 'State EMS Transport' },
    { number: '1078', label: 'NDMA National Control Room', scope: 'National Disaster Response' },
    { number: '1070', label: 'State / UT SDMA Helpline', scope: 'District Control Room' },
  ],
  administrativeUnitLabel: 'State / District',
  sourceAdapters: [
    {
      id: 'ndma_sachet',
      name: 'NDMA SACHET CAP Feed',
      authority: 'National Disaster Management Authority (Govt. of India)',
      activeInCurrentPhase: true,
      note: 'Pan-India CAP district warnings & severity advisories',
    },
    {
      id: 'imd',
      name: 'IMD Mausam Warnings',
      authority: 'India Meteorological Department',
      activeInCurrentPhase: true,
      note: 'Optional endpoint via IMD_WARNINGS_API_URL (surfaced via SACHET when unwhitelisted)',
    },
    {
      id: 'cwc',
      name: 'CWC Flood Stations',
      authority: 'Central Water Commission',
      activeInCurrentPhase: true,
      note: 'Optional endpoint via CWC_FLOOD_API_URL',
    },
  ],
  scopeNote: 'India Operational Scope — Maps, facilities, routes, helplines, and alerts operate strictly across India.',
};

export const COUNTRY_REGISTRY: Record<SupportedCountryCode, CountryConfig> = {
  IN: INDIA_CONFIG,
};

export function isWithinCountryBounds(lat: number, lng: number): boolean {
  const box = INDIA_CONFIG.boundingBox;
  return lat >= box.minLat && lat <= box.maxLat && lng >= box.minLng && lng <= box.maxLng;
}

export const INDIA_DISASTER_TYPES: DisasterType[] = [
  'Flood',
  'Landslide',
  'Earthquake',
  'Cyclone',
  'Heatwave',
  'Drought',
  'Industrial Emergency',
  'Other',
];
