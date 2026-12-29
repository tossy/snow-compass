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
}

export interface ResortLive {
  snow: SnowDay[] | null;
  forecast: ForecastDay[] | null;
}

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
