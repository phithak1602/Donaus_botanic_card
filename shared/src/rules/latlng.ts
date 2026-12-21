export interface LatLng {
  lat: number;
  lng: number;
}

export type LatLngProblem = 'empty' | 'short_link' | 'swapped' | 'outside' | 'single' | 'unreadable';

const LAT = { min: 5, max: 21 };
const LNG = { min: 97, max: 106 };

const DMS =
  /(\d+)\s*°\s*(\d+)\s*['′’]\s*([\d.]+)\s*(?:["″”]|'')\s*([NS])[\s,]*(\d+)\s*°\s*(\d+)\s*['′’]\s*([\d.]+)\s*(?:["″”]|'')\s*([EW])/i;
const PIN = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/;
const PAIR = /(?:^|[^\d.])(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?![\d.])/;
const SPACED = /(?:^|[^\d.])(-?\d{1,3}\.\d+)\s+(-?\d{1,3}\.\d+)(?![\d.])/;
const SHORT = /(?:maps\.app\.goo\.gl|goo\.gl\/maps)\//i;

const inside = (lat: number, lng: number) => lat > LAT.min && lat < LAT.max && lng > LNG.min && lng < LNG.max;
const round = (n: number) => Math.round(n * 1e6) / 1e6;

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function pairOf(text: string): [number, number] | null {
  const d = DMS.exec(text);
  if (d) {
    const lat = (Number(d[1]) + Number(d[2]) / 60 + Number(d[3]) / 3600) * (/s/i.test(d[4]) ? -1 : 1);
    const lng = (Number(d[5]) + Number(d[6]) / 60 + Number(d[7]) / 3600) * (/w/i.test(d[8]) ? -1 : 1);
    return [lat, lng];
  }
  const m = PIN.exec(text) ?? PAIR.exec(text) ?? SPACED.exec(text);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function readLatLng(input: string): { point: LatLng; problem: null } | { point: null; problem: LatLngProblem } {
  const text = decoded(input).trim();
  if (!text) return { point: null, problem: 'empty' };
  const pair = pairOf(text);
  if (!pair) {
    if (SHORT.test(text)) return { point: null, problem: 'short_link' };
    return { point: null, problem: /^[\s(]*-?\d+(?:\.\d+)?[\s),]*$/.test(text) ? 'single' : 'unreadable' };
  }
  const [lat, lng] = pair;
  if (inside(lat, lng)) return { point: { lat: round(lat), lng: round(lng) }, problem: null };
  return { point: null, problem: inside(lng, lat) ? 'swapped' : 'outside' };
}

export const parseLatLng = (text: string): LatLng | null => readLatLng(text).point;

export const latLngText = (p: LatLng): string => `${p.lat}, ${p.lng}`;
