import { motion } from "framer-motion";

type Props = { label?: string; sub?: string };

export function ScanningOverlay({ label = "AI SCANNING", sub = "Neural mesh inference · YOLO26" }: Props) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-xl">
      <div className="absolute inset-0 bg-gradient-to-b from-cyan-500/10 via-transparent to-fuchsia-500/10" />
      <motion.div
        className="absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent"
        animate={{ top: ["10%", "90%", "10%"] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
      />
      <motion.div
        className="absolute inset-0 bg-[linear-gradient(transparent_0%,rgba(0,240,255,0.06)_50%,transparent_100%)]"
        style={{ height: "40%" }}
        animate={{ top: ["-40%", "100%"] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }}
      />
      <div className="relative z-10 flex flex-col items-center gap-2 px-4 text-center">
        <motion.div
          className="font-display text-xs tracking-[0.35em] text-cyan-200/90"
          animate={{ opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 1.6, repeat: Infinity }}
        >
          {label}
        </motion.div>
        <div className="text-[11px] text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
