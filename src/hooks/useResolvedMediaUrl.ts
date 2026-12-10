import { useEffect, useState } from 'react';
import {
  getCachedMediaUrl,
  isLocalBlobUrl,
  resolveMediaUrlAsync,
} from '../utils/localMediaStore';

export function useResolvedMediaUrl(mediaUrl: string): string {
  const [resolved, setResolved] = useState<string>(() =>
    getCachedMediaUrl(mediaUrl)
  );

  useEffect(() => {
    if (!isLocalBlobUrl(mediaUrl)) {
      setResolved(mediaUrl);
      return;
    }

    const cached = getCachedMediaUrl(mediaUrl);
    if (cached) {
      setResolved(cached);
      return;
    }

    let cancelled = false;
    resolveMediaUrlAsync(mediaUrl).then((url) => {
      if (!cancelled && url) {
        setResolved(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [mediaUrl]);

  return resolved;
}
