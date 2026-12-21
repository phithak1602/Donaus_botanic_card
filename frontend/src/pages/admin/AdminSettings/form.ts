import { createContext, useContext } from 'react';

export interface FormChecks {
  errorOf: (id: string) => string | undefined;
  leave: (id: string) => void;
}

export const ChecksContext = createContext<FormChecks>({ errorOf: () => undefined, leave: () => undefined });

export const useChecks = (): FormChecks => useContext(ChecksContext);
