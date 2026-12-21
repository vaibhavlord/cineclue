import React, { useEffect, useState } from 'react';

// TMDB serves the same still at several sizes. Its CDN occasionally stalls for many seconds on
// one URL; a different size of the same image is a separate cache entry and usually arrives fast.
const SIZE_FALLBACKS = ['w1280', 'w780', 'original'];
const STALL_TIMEOUT_MS = 2200;

function sizeVariant(url: string, attempt: number): string {
  const match = url.match(/\/t\/p\/(w\d+|original)\//);
  if (!match || attempt === 0) return url;
  const sizes = SIZE_FALLBACKS.filter((s) => s !== match[1]);
  const size = sizes[(attempt - 1) % sizes.length];
  return url.replace(`/t/p/${match[1]}/`, `/t/p/${size}/`);
}

interface SceneImageProps {
  src: string;
  alt: string;
  className?: string;
  onFailed?: () => void;
}

/** A scene still that shows a spinner while loading and retries another size if TMDB stalls. */
export const SceneImage: React.FC<SceneImageProps> = ({ src, alt, className, onFailed }) => {
  // Attempts and load state are tied to the exact URL, so a new `src` starts fresh without a
  // reset effect (a reset effect can run *after* a cached image's load event and hide it).
  const [attemptState, setAttemptState] = useState<{ src: string; attempt: number }>({ src, attempt: 0 });
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  const attempt = attemptState.src === src ? attemptState.attempt : 0;
  const currentSrc = sizeVariant(src, attempt);
  const loaded = loadedUrl === currentSrc;
  const maxAttempts = SIZE_FALLBACKS.length;

  const tryNextSize = () => {
    if (attempt < maxAttempts - 1) {
      setAttemptState({ src, attempt: attempt + 1 });
    } else {
      onFailed?.();
    }
  };

  useEffect(() => {
    if (loaded || attempt >= maxAttempts - 1) return;
    const timer = window.setTimeout(() => setAttemptState({ src, attempt: attempt + 1 }), STALL_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [attempt, loaded, maxAttempts, src]);

  return (
    <>
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-8 h-8 border-2 border-[#EC5A49] border-t-transparent rounded-full animate-spin" />
        </div>
      )}
      <img
        key={currentSrc}
        src={currentSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        decoding="async"
        onLoad={() => setLoadedUrl(currentSrc)}
        onError={tryNextSize}
        ref={(el) => {
          // Already-cached images can finish before React attaches onLoad
          if (el && el.complete && el.naturalWidth > 0 && loadedUrl !== currentSrc) {
            setLoadedUrl(currentSrc);
          }
        }}
        className={`${className || ''} transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        draggable={false}
      />
    </>
  );
};
