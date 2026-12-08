'use client';

import { useState } from 'react';
import { mapEmbedSrc } from '@/data/site';

export default function OfficeMap() {
  const [loaded, setLoaded] = useState(false);

  return loaded ? (
    <>
      <iframe title="Beltus office location on Google Maps" src={mapEmbedSrc} width="100%" height="260" referrerPolicy="no-referrer" allowFullScreen />
      <button type="button" className="min-h-11 px-4 text-sm font-semibold text-electric-800" onClick={() => setLoaded(false)}>Hide map</button>
    </>
  ) : (
    <div className="flex min-h-[14rem] flex-col items-center justify-center gap-3 bg-mist-50 p-5 text-center">
      <p className="text-sm text-mist-500">Loading the map connects to Google, which may use cookies.</p>
      <button type="button" className="min-h-11 rounded-full border border-ink-900/15 px-4 text-sm font-semibold text-ink-950" onClick={() => setLoaded(true)}>Load Google Maps</button>
    </div>
  );
}
