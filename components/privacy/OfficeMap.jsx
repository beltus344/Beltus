'use client';

import { useEffect, useState } from 'react';
import { mapEmbedSrc } from '@/data/site';

export default function OfficeMap() {
  const [src, setSrc] = useState();

  // The streamed page moves into place before hydration. Setting src earlier starts the map twice.
  useEffect(() => {
    setSrc(mapEmbedSrc);
  }, []);

  return (
    <iframe
      title="Beltus office location on Google Maps"
      src={src}
      loading="eager"
      width="100%"
      height="260"
      referrerPolicy="no-referrer"
      allowFullScreen
    />
  );
}
