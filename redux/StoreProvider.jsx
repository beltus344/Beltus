'use client';

import { useState } from 'react';
import { Provider } from 'react-redux';
import { makeStore } from './store';

export default function StoreProvider({ children }) {
  // A late-loading section still needs the server snapshot while it hydrates,
  // even if the browser has already reported its motion preference.
  const [{ store, serverState }] = useState(() => {
    const store = makeStore();
    return { store, serverState: store.getState() };
  });
  return <Provider store={store} serverState={serverState}>{children}</Provider>;
}
