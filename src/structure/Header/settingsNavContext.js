import { createContext } from 'react';

/** `{ active, items, onSelect }`; null outside the header's Settings modals, so the sidebar stays hidden. */
export const SettingsNavContext = createContext(null);
