import React from 'react';
import logoDark from '../media/logo-dark.webp';
import logoLight from '../media/logo-light.webp';

interface OdiseaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  /** "light" y "dark" fijan el tipo de fondo; "adaptive" sigue el tema activo. */
  surface?: 'adaptive' | 'light' | 'dark';
  className?: string;
}

const HEIGHTS = { sm: 'h-8', md: 'h-9', lg: 'h-11' } as const;

export function OdiseaLogo({ size = 'md', surface = 'adaptive', className = '' }: OdiseaLogoProps) {
  const img = `${HEIGHTS[size]} w-auto max-w-none select-none`;
  return (
    <span className={`inline-flex items-center shrink-0 ${className}`}>
      {surface !== 'dark' && (
        <img
          src={logoLight}
          alt="Odisea Live"
          width={600}
          height={144}
          className={`${img} ${surface === 'adaptive' ? 'dark:hidden' : ''}`}
        />
      )}
      {surface !== 'light' && (
        <img
          src={logoDark}
          alt="Odisea Live"
          width={600}
          height={144}
          className={`${img} ${surface === 'adaptive' ? 'hidden dark:block' : ''}`}
        />
      )}
    </span>
  );
}
