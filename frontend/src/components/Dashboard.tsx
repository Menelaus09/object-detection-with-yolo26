import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Cpu,
  Download,
  Image as ImageIcon,
  Sparkles,
  Timer,
  TriangleAlert,
  Video,
  Zap,
} from "lucide-react";
import {
  detectImage,
  detectVideo,
  fileUrl,
  fetchHealth,
  pollJob,
  type JobStatus,
  type SpeedProfile,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { CyberBackground } from "@/components/CyberBackground";
import { ScanningOverlay } from "@/components/ScanningOverlay";
import { UploadZone, type PickedKind } from "@/components/UploadZone";
import { VideoPlayer } from "@/components/VideoPlayer";

async function downloadBlob(url: string, filename: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Download failed");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Dashboard() {
  const [health, setHealth] = useState<{ device: string; model: string } | null>(null);
  const [conf, setConf] = useState(0.25);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<Exclude<PickedKind, null> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [jobState, setJobState] = useState<JobStatus | null>(null);
  /** 仅对「下一次上传的视频」生效；图像流程忽略 */
  const [videoSpeedMode, setVideoSpeedMode] = useState(false);
  /** 默认车辆场景，适配非固定机位的高速公路测试 */
  const [videoSpeedProfile, setVideoSpeedProfile] = useState<SpeedProfile>("vehicle");
  const [videoMpp, setVideoMpp] = useState("");

  useEffect(() => {
    fetchHealth()
      .then((h) => setHealth({ device: h.device, model: h.model }))
      .catch(() => setHealth({ device: "unknown", model: "yolo26n.pt" }));
  }, []);

  const reset = useCallback(() => {
    setError(null);
    setJobId(null);
    setOriginalUrl(null);
    setResultUrl(null);
    setVideoProgress(0);
    setJobState(null);
    setFile(null);
    setKind(null);
  }, []);

  const onPick = useCallback(
    async (f: File, k: Exclude<PickedKind, null>) => {
      reset();
      setFile(f);
      setKind(k);
      setBusy(true);
      setError(null);
      try {
        if (k === "image") {
          const r = await detectImage(f, conf);
          setJobId(r.job_id);
          setOriginalUrl(fileUrl(r.original_url));
          setResultUrl(fileUrl(r.result_url));
        } else {
          const r = await detectVideo(f, conf, {
            speedMode: videoSpeedMode,
            metersPerPixel: videoMpp,
            speedProfile: videoSpeedProfile,
          });
          setJobId(r.job_id);
          setJobState({
            job_id: r.job_id,
            status: "queued",
            progress: 0,
            error: null,
            speed_mode: r.speed_mode,
            meters_per_pixel: r.meters_per_pixel ?? null,
            speed_profile: r.speed_profile,
          });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "请求失败");
      } finally {
        setBusy(false);
      }
    },
    [conf, reset, videoSpeedMode, videoSpeedProfile, videoMpp],
  );

  useEffect(() => {
    if (!jobId || kind !== "video") return;
    let cancelled = false;
    const tick = async () => {
      try {
        const s = await pollJob(jobId);
        if (cancelled) return;
        setJobState(s);
        setVideoProgress(s.progress);
        if (s.original_url) setOriginalUrl(fileUrl(s.original_url));
        if (s.status === "done" && s.result_url) {
          setResultUrl(fileUrl(s.result_url));
        }
        if (s.status === "error") {
          setError(s.error || "视频处理失败");
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "轮询失败");
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 450);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [jobId, kind]);

  const scanning = useMemo(() => {
    if (busy) return true;
    if (kind === "video" && jobState && jobState.status !== "done" && jobState.status !== "error") return true;
    return false;
  }, [busy, jobState, kind]);

  const confPercent = Math.round(conf * 100);

  return (
    <div className="relative min-h-screen">
      <CyberBackground />
      <div className="relative z-10 mx-auto flex max-w-[1600px] flex-col gap-6 px-4 py-8 lg:flex-row lg:px-8">
        {/* Left */}
        <aside className="w-full shrink-0 space-y-4 lg:w-80">
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            className="font-display text-2xl font-bold tracking-[0.2em] text-glow-cyan"
          >
            NEURAL<span className="text-fuchsia-400">VISION</span>
          </motion.div>
          <p className="text-sm leading-relaxed text-slate-400">
            Ultralytics <span className="text-cyan-300">YOLO26</span> 实时目标检测 — 赛博界面，端到端推理。
          </p>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4 text-cyan-300" />
                模型状态
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-300">
              <div className="flex items-center justify-between rounded-lg border border-white/5 bg-black/30 px-3 py-2">
                <span className="text-slate-500">Device</span>
                <span className="font-mono text-cyan-200">{health?.device ?? "…"}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/5 bg-black/30 px-3 py-2">
                <span className="text-slate-500">Weights</span>
                <span className="max-w-[160px] truncate font-mono text-xs text-fuchsia-200">
                  {health?.model ?? "yolo26n.pt"}
                </span>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-xs text-slate-400">
                <Zap className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                CUDA 可用时自动使用 GPU；否则回退 CPU（仍可用，速度较慢）。
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-fuchsia-300" />
                置信度阈值
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>CONF</span>
                <span className="font-mono text-cyan-200">{confPercent}%</span>
              </div>
              <Slider
                value={[confPercent]}
                min={5}
                max={95}
                step={1}
                onValueChange={(v) => setConf((v[0] ?? 25) / 100)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Timer className="h-4 w-4 text-cyan-300" />
                视频 · 速度模式
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs text-slate-400">
              <p>
                选择场景后，仅在目标类别框下叠加速度：车辆为{" "}
                <span className="text-fuchsia-200">km/h</span>（有标定）或{" "}
                <span className="text-fuchsia-200">px/s</span>；跑步为{" "}
                <span className="text-fuchsia-200">配速</span> 或 px/s。全画面仍检测所有类别并画框。
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => setVideoSpeedProfile("vehicle")}
                  className={`rounded-lg border px-2 py-2 text-center text-[11px] font-medium transition ${
                    videoSpeedProfile === "vehicle"
                      ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-100"
                      : "border-white/10 bg-black/30 text-slate-400 hover:bg-white/5"
                  }`}
                >
                  公路 / 车辆
                  <div className="mt-0.5 font-normal text-[10px] text-slate-500">car bus truck…</div>
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => setVideoSpeedProfile("runner")}
                  className={`rounded-lg border px-2 py-2 text-center text-[11px] font-medium transition ${
                    videoSpeedProfile === "runner"
                      ? "border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-100"
                      : "border-white/10 bg-black/30 text-slate-400 hover:bg-white/5"
                  }`}
                >
                  操场 / 人
                  <div className="mt-0.5 font-normal text-[10px] text-slate-500">配速 min/km</div>
                </button>
              </div>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 transition hover:bg-white/5">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-cyan-400"
                  checked={videoSpeedMode}
                  onChange={(e) => setVideoSpeedMode(e.target.checked)}
                  disabled={scanning}
                />
                <span className="text-sm text-slate-200">启用速度 / 配速叠加</span>
              </label>
              <div className="space-y-1.5">
                <span className="text-slate-500">
                  米/像素（可选）
                  {videoSpeedProfile === "vehicle"
                    ? " — 用于换算 km/h（如已知车道线间距或龙门架间距在画面中的像素）"
                    : " — 用于换算配速（跑道实长 ÷ 像素）"}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  placeholder="例: 0.015 ~ 0.05"
                  value={videoMpp}
                  onChange={(e) => setVideoMpp(e.target.value)}
                  disabled={scanning || !videoSpeedMode}
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 font-mono text-sm text-cyan-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none disabled:opacity-40"
                />
                <p className="text-[10px] leading-snug text-slate-600">
                  移动机位、透视变化会带来误差；车辆模式用框底中心近似接地点，适合顺车流方向的分量占主导时参考。
                </p>
              </div>
            </CardContent>
          </Card>
        </aside>

        {/* Center */}
        <main className="min-w-0 flex-1 space-y-4">
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-fuchsia-300" />
                输入源
              </CardTitle>
              {file && (
                <Button variant="ghost" size="sm" type="button" onClick={reset} disabled={scanning}>
                  清除
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <UploadZone onFile={onPick} disabled={scanning} />
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200"
                  >
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>
              {kind === "video" && scanning && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>处理进度</span>
                    <span className="font-mono text-cyan-200">{videoProgress}%</span>
                  </div>
                  <Progress value={videoProgress} />
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="relative min-h-[320px] overflow-hidden">
            <CardHeader>
              <CardTitle>预览 · 对比</CardTitle>
            </CardHeader>
            <CardContent className="relative">
              {!file && (
                <div className="flex min-h-[240px] items-center justify-center text-sm text-slate-500">
                  上传图像或视频以开始推理
                </div>
              )}
              {file && kind === "image" && busy && (
                <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/50">
                  <ScanningOverlay />
                </div>
              )}
              {file && kind === "image" && originalUrl && resultUrl && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-slate-500">
                      <ImageIcon className="h-3.5 w-3.5" /> 原始
                    </div>
                    <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black/40">
                      <img src={originalUrl} alt="original" className="max-h-[420px] w-full object-contain" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-slate-500">
                      <Sparkles className="h-3.5 w-3.5 text-cyan-300" /> 检测
                    </div>
                    <div className="relative overflow-hidden rounded-xl border border-cyan-500/30 bg-black/40 shadow-neon">
                      <img src={resultUrl} alt="detected" className="max-h-[420px] w-full object-contain" />
                    </div>
                  </div>
                </div>
              )}
              {file && kind === "video" && originalUrl && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-slate-500">
                      <Video className="h-3.5 w-3.5" /> 原始
                    </div>
                    <VideoPlayer src={originalUrl} />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-slate-500">
                      <Sparkles className="h-3.5 w-3.5 text-cyan-300" />{" "}
                      {jobState?.speed_mode
                        ? jobState.speed_profile === "vehicle"
                          ? "检测 + 车辆速度 (km/h)"
                          : "检测 + 跑步配速"
                        : "检测 + 追踪"}
                    </div>
                    <div className="relative">
                      {resultUrl ? (
                        <VideoPlayer src={resultUrl} />
                      ) : (
                        <div className="relative flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-cyan-500/20 bg-black/60">
                          <ScanningOverlay
                            sub={
                              jobState?.speed_mode
                                ? jobState.speed_profile === "vehicle"
                                  ? "速度模式 · 车辆 km/h 估算中"
                                  : "速度模式 · 人员配速估算中"
                                : "Video track stream · 检测与 ID 绘制中"
                            }
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {file && kind === "video" && !originalUrl && (
                <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/50">
                  <ScanningOverlay />
                </div>
              )}
            </CardContent>
          </Card>
        </main>

        {/* Right */}
        <aside className="w-full shrink-0 space-y-4 lg:w-96">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">结果与导出</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs text-slate-400">
                Job ID
                <div className="mt-1 font-mono text-[11px] text-cyan-200/90">{jobId ?? "—"}</div>
              </div>
              <div className="grid gap-2">
                <Button
                  variant="glowMagenta"
                  className="w-full justify-center gap-2"
                  type="button"
                  disabled={!originalUrl}
                  onClick={() => originalUrl && downloadBlob(originalUrl, file ? `original_${file.name}` : "original.bin")}
                >
                  <Download className="h-4 w-4" />
                  下载原始文件
                </Button>
                <Button
                  className="w-full justify-center gap-2"
                  type="button"
                  disabled={!resultUrl}
                  onClick={() => {
                    if (!resultUrl) return;
                    const fallback =
                      file != null
                        ? `${file.name.replace(/\.[^.]+$/, "")}_yolo26${kind === "video" ? ".mp4" : ".png"}`
                        : "result.bin";
                    void downloadBlob(resultUrl, jobState?.result_filename ?? fallback);
                  }}
                >
                  <Download className="h-4 w-4" />
                  下载检测结果
                </Button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                图像输出为 PNG 标注图；视频为 MP4（OpenCV mp4v）。                速度模式结果文件名为{" "}
                <span className="font-mono text-slate-400">*_yolo26_speed.mp4</span>
                。数值由像素位移估算，车辆场景选「公路/车辆」并尽量标定米/像素后更接近真实车速。
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">体验亮点</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-400">
              <p>· 玻璃拟态 + 霓虹光晕 + 矩阵雨背景</p>
              <p>· 扫描线与「AI SCANNING」动效</p>
              <p>· 视频自定义控件与进度轮询</p>
              <p>· 速度模式：车辆 km/h 或跑步配速（可选标定）</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
