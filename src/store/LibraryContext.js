import { createContext, useContext } from 'react';

// Commands and durable library data are shared without subscribing every
// screen to the native playhead.
export const LibraryContext = createContext(null);

export function useLibrarySession() {
  return useContext(LibraryContext);
}
