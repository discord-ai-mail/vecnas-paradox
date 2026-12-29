import { useEffect, useRef } from 'react';
export interface CinematicVideoProps {
  src: string; poster?: string; active?: boolean; loop?: boolean; muted?: boolean;
  className?: string; onEnded?: () => void; onError?: () => void;
}
/** Lightweight MP4 surface for Director-rendered assets. Decorative playback is muted by default. */
export function CinematicVideo({ src, poster, active = true, loop = false, muted = true, className = '', onEnded, onError }: CinematicVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!active || reduceMotion) { video.pause(); if (!loop) video.currentTime = 0; return; }
    const result = video.play();
    if (result) void result.catch(() => undefined);
    return () => video.pause();
  }, [active, loop, src]);
  return <video ref={videoRef} className={`vp-cinematic-video ${className}`.trim()} src={src} poster={poster}
    autoPlay={active} loop={loop} muted={muted} playsInline preload="metadata" aria-hidden="true"
    onEnded={onEnded} onError={onError} />;
}
