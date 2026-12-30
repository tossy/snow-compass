export interface Resort {
  id: string;
  name_ja: string;
  name_en: string;
  prefecture: string;
  lat: number;
  lon: number;
  peak_m: number | null;
  base_m: number | null;
  course_count: number | null;
  max_slope_deg: number | null;
  longest_run_m: number | null;
  beginner_pct: number | null;
  intermediate_pct: number | null;
  advanced_pct: number | null;
  ungroomed_pct: number | null;
  has_gondola: boolean;
  day_ticket_jpy: number | null;
  powder_pick: boolean;
  official_url: string | null;
  surfsnow_url: string;
  drive_minutes: Record<string, number>;
  /** Number of lifts by type. Types the resort does not have are 0 or missing. */
  lifts?: Partial<Record<LiftType, number>>;
  live_camera_url?: string | null;
  /** Surf&Snow bus tour page, when the resort has one. */
  bus_tour_url?: string | null;
  access?: Access;
}

export type LiftType = "gondola" | "ropeway" | "quad" | "triple" | "double" | "single";

/** Directions as free text from the resort's access page. */
export interface Access {
  car: string | null;
  train: string | null;
  bus_contact: string | null;
}

export interface RoadInfoLink {
  name: string;
  url: string;
}

/** Road condition sites: `default` applies everywhere, `prefectures` adds local ones. */
export interface RoadInfo {
  default: RoadInfoLink[];
  prefectures: Record<string, RoadInfoLink[]>;
}

export interface Origin {
  id: string;
  name: string;
}

export interface SnowDay {
  date: string;
  snow_depth_cm: number | null;
  snow_quality: string | null;
  status: string | null;
}

export interface ForecastDay {
  date: string;
  snowfall_cm: number | null;
  rain_mm: number | null;
  temp_max_c: number | null;
  temp_min_c: number | null;
  wind_max_ms: number | null;
  gust_max_ms: number | null;
  weather_code: number | null;
  base_temp_max_c: number | null;
  base_temp_min_c: number | null;
  base_rain_mm: number | null;
  // Halfway up and at the base. Missing in data collected before these were added.
  mid_snowfall_cm?: number | null;
  mid_rain_mm?: number | null;
  mid_temp_max_c?: number | null;
  mid_temp_min_c?: number | null;
  base_snowfall_cm?: number | null;
}

/** Model snowfall at the peak since 1 November, up to `to`. Compared with `Normals`. */
export interface SeasonSnowfall {
  from: string;
  to: string;
  total_cm: number;
}

export interface ResortLive {
  snow: SnowDay[] | null;
  forecast: ForecastDay[] | null;
  season_snowfall?: SeasonSnowfall | null;
}

/**
 * Normal cumulative snowfall: resort id -> cm from 1 November up to and including each
 * day of the season (index 0 = 1 November), averaged over `seasons`.
 */
export interface Normals {
  seasons: string[];
  resorts: Record<string, number[]>;
}

export interface PisteLine {
  name: string | null;
  /** OpenStreetMap piste:difficulty: novice, easy, intermediate, advanced, expert, freeride */
  difficulty?: string | null;
  area: boolean;
  /** Inside this resort's outline; false for a neighbouring resort's run. */
  own: boolean;
  /** [lat, lon] pairs */
  line: [number, number][];
}

export interface LiftLine {
  name: string | null;
  /** OpenStreetMap aerialway: gondola, cable_car, chair_lift, t-bar, magic_carpet, ... */
  type: string;
  own: boolean;
  line: [number, number][];
  /** People per chair or cabin, when OpenStreetMap has it. */
  seats?: number | null;
}

/** Runs and lifts around one resort, from OpenStreetMap. */
export interface PisteData {
  resort_id: string;
  radius_m: number;
  /** Name of the OpenStreetMap ski-area outline used to tell own runs apart, or null. */
  area_name: string | null;
  pistes: PisteLine[];
  lifts: LiftLine[];
  /** Gentle stretches of the resort's own runs, as lines of [lat, lon] pairs. */
  flats?: [number, number][][];
}

/** Resort id -> how many of its own runs and lifts, and neighbours' runs, the piste file has. */
export type PisteIndex = Record<string, { pistes: number; lifts: number; nearby_pistes: number }>;

export interface Latest {
  generated_at: string;
  today: string;
  resorts: Record<string, ResortLive>;
  errors: { resort_id: string | null; source: string; message: string }[];
}

/** Season history: resort id -> ISO date -> snow depth in cm. Only reported days are stored. */
export interface History {
  season: string;
  resorts: Record<string, Record<string, number>>;
}
