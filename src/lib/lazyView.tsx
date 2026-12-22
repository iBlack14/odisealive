import React, { Suspense } from 'react';

function ViewFallback() {
  return (
    <div role="status" aria-label="Cargando" className="min-h-[60vh] flex items-center justify-center">
      <span className="w-6 h-6 rounded-full border-2 border-line dark:border-night-line border-t-brand dark:border-t-brand-sky animate-spin" />
    </div>
  );
}

/** Carga una vista bajo demanda, con su propio Suspense para no desmontar al padre. */
export function lazyView<P extends object>(load: () => Promise<React.ComponentType<P>>) {
  const View = React.lazy(async () => ({ default: await load() })) as unknown as React.ComponentType<P>;
  return function LazyView(props: P) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <View {...props} />
      </Suspense>
    );
  };
}
