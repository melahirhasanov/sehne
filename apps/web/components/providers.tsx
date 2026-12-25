'use client';

import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ApiFailure } from '@/lib/api';
import { ME } from '@/lib/session';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const queryClient: QueryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 15_000, retry: (count, error) => count < 1 && error instanceof ApiFailure && (error.status === 0 || error.status >= 500) } },
      // Giriş bitibsə və ya icazə dəyişibsə, hesab yenidən oxunur və səhifə özü düzgün yerə keçir.
      queryCache: new QueryCache({
        onError: (error, query) => {
          if (query.queryKey[0] !== ME[0] && error instanceof ApiFailure && [401, 403].includes(error.status)) void queryClient.invalidateQueries({ queryKey: ME });
        },
      }),
    });
    return queryClient;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
