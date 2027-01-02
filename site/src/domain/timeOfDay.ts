export const TOD_BANDS = ["morning", "day", "evening", "night"] as const;
export type TodBand = (typeof TOD_BANDS)[number];

export type StageLight = {
  id?: string;
  x: number;
  y: number;
  radius: number;
  kind: "hearth" | "lamp" | "string" | string;
};

export const TOD_DOTS: { id: TodBand; label: string }[] = [
  { id: "morning", label: "AM" },
  { id: "day", label: "Day" },
  { id: "evening", label: "PM" },
  { id: "night", label: "Night" },
];

export function timeOfDayBand(date: Date = new Date()): TodBand {
  const hour = date.getHours();
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

export function resolveTod(override: string, date: Date = new Date()): TodBand {
  if ((TOD_BANDS as readonly string[]).includes(override)) return override as TodBand;
  return timeOfDayBand(date);
}

export function readTodQuery(search = ""): TodBand | "" {
  try {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const value = params.get("tod") || "";
    return (TOD_BANDS as readonly string[]).includes(value) ? (value as TodBand) : "";
  } catch {
    return "";
  }
}

export function lightsFromLayout(layout: { lights?: StageLight[] } | undefined): StageLight[] {
  return layout && Array.isArray(layout.lights) ? layout.lights : [];
}

export function visibleStageLights(lights: StageLight[], pieces: { id?: string }[]): StageLight[] {
  const ids = new Set((pieces || []).map((row) => row && row.id).filter((id): id is string => Boolean(id)));
  return (lights || []).filter((light) => {
    if (!light || !(Number(light.radius) > 0)) return false;
    if (!light.id) return true;
    return ids.has(light.id);
  });
}

export function projectLightStyle(light: StageLight): Record<string, string> {
  const x = Number(light?.x);
  const y = Number(light?.y);
  const radius = Number(light?.radius);
  return {
    "--light-x": `${Number.isFinite(x) ? x : 50}%`,
    "--light-y": `${Number.isFinite(y) ? y : 50}%`,
    "--light-r": `${Number.isFinite(radius) && radius > 0 ? radius : 12}%`,
  };
}

export function projectFloorPoolStyle(light: StageLight): Record<string, string> {
  const x = Number(light?.x);
  const y = Number(light?.y);
  const radius = Number(light?.radius);
  const r = Number.isFinite(radius) && radius > 0 ? radius : 12;
  const poolY = Math.min(82, Math.round(((Number.isFinite(y) ? y : 50) + r * 1.6) * 10) / 10);
  return {
    "--light-x": `${Number.isFinite(x) ? x : 50}%`,
    "--light-y": `${poolY}%`,
    "--light-r": `${r}%`,
  };
}

export function todLabel(band: string, room: string, lights: StageLight[]): string {
  const names: Record<string, string> = { morning: "Morning", day: "Day", evening: "Evening", night: "Night" };
  const title = names[band] || "Day";
  const kinds = new Set((lights || []).map((light) => light && light.kind).filter(Boolean));
  let detail = "";
  if (band === "morning" && room === "kitchen") detail = "Coffee time";
  else if (band === "night" && room === "bedroom") detail = "Tucked in";
  else if (band === "evening" || band === "night") {
    if (kinds.has("hearth")) detail = "Hearth lit";
    else if (kinds.has("string")) detail = "String lights on";
    else if (kinds.has("lamp")) detail = "Lamps lit";
  } else if (band === "morning" && kinds.has("lamp")) {
    detail = "Soft lamps";
  }
  return detail ? `${title} · ${detail}` : title;
}
