import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { FileVideo, ImageIcon, Upload } from "lucide-react";
import { cn } from "@/lib/utils";

export type PickedKind = "image" | "video" | null;

type Props = {
  onFile: (file: File, kind: Exclude<PickedKind, null>) => void;
  disabled?: boolean;
};

const imageExt = /\.(jpe?g|png|webp)$/i;
const videoExt = /\.(mp4|mov|avi)$/i;

export function UploadZone({ onFile, disabled }: Props) {
  const [drag, setDrag] = useState(false);

  const classify = (name: string): Exclude<PickedKind, null> | null => {
    if (imageExt.test(name)) return "image";
    if (videoExt.test(name)) return "video";
    return null;
  };

  const handleFiles = useCallback(
    (list: FileList | null) => {
      if (!list?.length || disabled) return;
      const f = list[0];
      const k = classify(f.name);
      if (!k) return;
      onFile(f, k);
    },
    [disabled, onFile],
  );

  return (
    <motion.div
      layout
      onDragEnter={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        "group relative flex min-h-[220px] cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border border-dashed border-cyan-500/35 bg-white/[0.02] p-8 transition-all",
        drag && "border-fuchsia-400/60 bg-fuchsia-500/5 shadow-neon",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <input
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.avi"
        className="absolute inset-0 z-10 cursor-pointer opacity-0"
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
      />
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
        <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/10 via-transparent to-fuchsia-500/10" />
      </div>
      <motion.div
        className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/30 bg-black/40 shadow-neon"
        whileHover={{ scale: 1.04 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        <Upload className="h-7 w-7 text-cyan-300" />
      </motion.div>
      <div className="relative text-center">
        <div className="font-display text-sm tracking-wide text-cyan-100">拖放或点击上传</div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
            <ImageIcon className="h-3.5 w-3.5 text-cyan-300" /> JPG / PNG / WEBP
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
            <FileVideo className="h-3.5 w-3.5 text-fuchsia-300" /> MP4 / MOV / AVI
          </span>
        </div>
      </div>
    </motion.div>
  );
}
