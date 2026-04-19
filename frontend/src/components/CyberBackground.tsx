import { motion } from "framer-motion";
import { MatrixRain } from "./MatrixRain";

export function CyberBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[#0a0a0a]" />
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 80% 50% at 50% -20%, rgba(138,43,226,0.35), transparent), radial-gradient(ellipse 60% 40% at 100% 0%, rgba(0,240,255,0.18), transparent), radial-gradient(ellipse 50% 30% at 0% 100%, rgba(255,0,170,0.15), transparent)",
        }}
      />
      <div
        className="absolute inset-0 bg-grid-fade"
        style={{ backgroundSize: "48px 48px", maskImage: "radial-gradient(ellipse at center, black 0%, transparent 70%)" }}
      />
      <MatrixRain className="absolute inset-0 h-full w-full" opacity={0.14} />
      {[...Array(18)].map((_, i) => (
        <motion.span
          key={i}
          className="absolute h-1 w-1 rounded-full bg-cyan-400/40 blur-[1px]"
          style={{
            left: `${(i * 53) % 100}%`,
            top: `${(i * 37) % 100}%`,
          }}
          animate={{ y: [0, -18, 0], opacity: [0.2, 0.9, 0.2] }}
          transition={{ duration: 4 + (i % 5), repeat: Infinity, ease: "easeInOut", delay: i * 0.12 }}
        />
      ))}
    </div>
  );
}
