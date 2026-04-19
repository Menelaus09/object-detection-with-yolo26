const raw = import.meta.env.VITE_API_URL ?? "";
export const API_BASE = raw.replace(/\/$/, "");

export function fileUrl(path: string) {
  if (path.startsWith("http")) return path;
  return `${API_BASE}${path}`;
}

export type DetectImageResponse = {
  job_id: string;
  type: "image";
  original_url: string;
  result_url: string;
  result_filename: string;
  confidence: number;
};

export type SpeedProfile = "runner" | "vehicle";

export type DetectVideoResponse = {
  job_id: string;
  type: "video";
  poll_url: string;
  confidence: number;
  speed_mode?: boolean;
  meters_per_pixel?: number | null;
  speed_profile?: SpeedProfile;
};

export type JobStatus = {
  job_id: string;
  status: "queued" | "processing" | "done" | "error";
  progress: number;
  error: string | null;
  original_url?: string;
  result_url?: string;
  result_filename?: string;
  speed_mode?: boolean;
  meters_per_pixel?: number | null;
  speed_profile?: SpeedProfile;
};

export async function detectImage(file: File, confidence: number): Promise<DetectImageResponse> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("confidence", String(confidence));
  const res = await fetch(`${API_BASE}/api/detect/image`, {
    method: "POST",
    body: fd,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export type VideoDetectOptions = {
  speedMode?: boolean;
  /** 米/像素：跑步场景换算配速；车辆场景换算 km/h；留空则仅显示 px/s */
  metersPerPixel?: string;
  /** runner=人+配速；vehicle=公路车+km/h */
  speedProfile?: SpeedProfile;
};

export async function detectVideo(
  file: File,
  confidence: number,
  options?: VideoDetectOptions,
): Promise<DetectVideoResponse> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("confidence", String(confidence));
  fd.append("speed_mode", options?.speedMode ? "true" : "false");
  fd.append("meters_per_pixel", options?.metersPerPixel?.trim() ?? "");
  fd.append("speed_profile", options?.speedProfile ?? "vehicle");
  const res = await fetch(`${API_BASE}/api/detect/video`, {
    method: "POST",
    body: fd,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function pollJob(jobId: string): Promise<JobStatus> {
  const res = await fetch(`${API_BASE}/api/jobs/${jobId}`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/api/health`);
  if (!res.ok) throw new Error("health check failed");
  return res.json() as Promise<{ status: string; device: string; model: string }>;
}
