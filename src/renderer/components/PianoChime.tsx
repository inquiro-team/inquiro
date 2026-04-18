import React, { useEffect, useRef } from "react";
import { useOrgStore } from "../store/useOrgStore.js";

/* Cherry 1 (from /plan-ceo-review): the ingest-complete piano chime.
 *
 * IGNITION's aesthetic signature is "像素视觉 + 印象主义暖色 + 钢琴音色".
 * When a node lands, a single soft C5 rings for ~600ms with a gentle
 * decay. No library. WebAudio oscillator + exponential ramp.
 */

export const PianoChime: React.FC = () => {
  const lastFinishedAt = useOrgStore((s) => s.ingest.lastFinishedAt);
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!lastFinishedAt) return;
    // Lazy-create the audio context so we don't spawn it at app startup.
    if (!ctxRef.current) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctxRef.current = new AC();
      } catch {
        return;
      }
    }
    const ctx = ctxRef.current;
    if (!ctx) return;

    const now = ctx.currentTime;
    // Two overtones: C5 fundamental + quiet E5 for a warmer, piano-like ring.
    playTone(ctx, 523.25, now, 0.22, 0.9); // C5
    playTone(ctx, 659.25, now + 0.01, 0.07, 0.7); // E5, softer, slight delay
    playTone(ctx, 783.99, now + 0.02, 0.04, 0.6); // G5, even softer
  }, [lastFinishedAt]);

  return null;
};

function playTone(
  ctx: AudioContext,
  freq: number,
  startTime: number,
  peakGain: number,
  decaySeconds: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, startTime);

  // Piano-like envelope: sharp attack, exponential decay.
  gain.gain.setValueAtTime(0, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + decaySeconds);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + decaySeconds + 0.05);
}
