import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Minus } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { PLAN_CATALOG } from '../../shared/rules';
import { QuickJoinBand } from './QuickJoinBand';
import type { DocTopic, PublicPageId } from './types';

interface PlansPageProps {
  locale: Locale;
  globalError?: string | null;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

export function PlansPage({
  locale,
  globalError,
  onNavigate,
  onOpenAuth,
  onQuickJoin,
}: PlansPageProps) {
  const isEn = locale === 'en';
  const [neededSeats, setNeededSeats] = useState(80);
  const [needsWhiteLabel, setNeedsWhiteLabel] = useState(true);

  const allPlans = [
    PLAN_CATALOG.free,
    PLAN_CATALOG.pro,
    PLAN_CATALOG.institutional,
    PLAN_CATALOG.custom,
  ];

  const recommendedPlan = useMemo(() => {
    return (
      allPlans.find(
        (p) =>
          p.maxParticipantsPerRoom >= neededSeats &&
          (!needsWhiteLabel || (p.allowWhiteLabel && p.allowLti)),
      ) || PLAN_CATALOG.custom
    );
  }, [neededSeats, needsWhiteLabel]);

  return (
    <div>
      {/* Header */}
      <section className="border-b border-line dark:border-night-line bg-white dark:bg-night-1">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16 space-y-4">
          <p className="text-xs font-semibold text-brand dark:text-brand-sky">
            Odisea Live <span aria-hidden="true">·</span> {isEn ? 'Plans & Quotas' : 'Planes en soles (PEN)'}
          </p>
          <h1
            className="font-display font-bold tracking-tight text-ink dark:text-white leading-[1.08] max-w-3xl [text-wrap:balance]"
            style={{ fontSize: 'clamp(2rem, 3.2vw, 2.95rem)' }}
          >
            {isEn
              ? 'Transparent pricing with clear room seats, monthly minutes, and storage quotas.'
              : 'Planes claros por participantes, minutos mensuales y almacenamiento en la nube.'}
          </h1>
          <p className="text-base text-body dark:text-slate-300 leading-relaxed max-w-[60ch]">
            {isEn
              ? 'Start free with mandatory room passcodes and whiteboard included, then upgrade when you need LTI 1.3, custom domains, or larger cohorts.'
              : 'Comienza gratis con clave de sala obligatoria y pizarra en tiempo real. Escala cuando necesites marca blanca, dominio propio o aulas LTI 1.3.'}
          </p>
        </div>
      </section>

      {/* Plan Cards */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10 sm:space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {allPlans.map((plan) => {
            const isHighlighted = plan.tier === recommendedPlan.tier;
            return (
              <div
                key={plan.tier}
                className={`rounded-xl p-6 flex flex-col justify-between space-y-6 border ${
                  isHighlighted
                    ? 'border-brand bg-white dark:bg-night-2 shadow-sm'
                    : 'border-line dark:border-night-line bg-white dark:bg-night-2'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-ink dark:text-white">
                      {plan.label}
                    </h2>
                    {isHighlighted && (
                      <span className="text-xs font-semibold text-brand dark:text-brand-sky">
                        {isEn ? 'Suggested' : 'Sugerido'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="font-display text-3xl font-bold tabular-nums text-ink dark:text-white">
                      S/ {plan.pricePenMonthly.toLocaleString('es-PE')}
                    </span>
                    <span className="text-xs text-muted dark:text-slate-400">/{isEn ? 'mo' : 'mes'}</span>
                  </div>

                  <ul className="space-y-2.5 pt-3 border-t border-line-soft dark:border-night-line text-xs sm:text-sm text-body dark:text-slate-300">
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
                      <span className="tabular-nums">Hasta {plan.maxParticipantsPerRoom.toLocaleString('es-PE')} por sala</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
                      <span className="tabular-nums">{plan.monthlyParticipantMinutes.toLocaleString('es-PE')} min/mes</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
                      <span className="tabular-nums">{plan.storageGb >= 1000 ? '1 TB' : `${plan.storageGb} GB`} en la nube</span>
                    </li>
                    <li className="flex items-center gap-2">
                      {plan.allowWhiteLabel ? (
                        <Check className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
                      ) : (
                        <Minus className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>Marca blanca y LTI 1.3</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isHighlighted
                      ? 'bg-brand hover:bg-brand-hover text-white'
                      : 'border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-ink dark:text-white hover:border-brand'
                  }`}
                >
                  {plan.pricePenMonthly === 0 ? 'Comenzar gratis' : 'Crear organización'}
                </button>
              </div>
            );
          })}
        </div>

        {/* Interactive Capacity Estimator */}
        <div className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-2">
            <h2 className="font-display text-xl font-bold text-ink dark:text-white">
              Calculadora rápida de capacidad
            </h2>
            <p className="text-sm text-body dark:text-slate-300">
              Ajusta el tamaño de tus clases o webinars para identificar qué plan cubre tu cuota sin sobredimensionar costos.
            </p>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium">
                <label htmlFor="calc-seats">Participantes por sala</label>
                <span className="font-mono tabular-nums text-brand dark:text-brand-sky">{neededSeats}</span>
              </div>
              <input
                id="calc-seats"
                type="range"
                min={10}
                max={1200}
                step={10}
                value={neededSeats}
                onChange={(e) => setNeededSeats(Number(e.target.value))}
                className="w-full accent-brand"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={needsWhiteLabel}
                onChange={(e) => setNeedsWhiteLabel(e.target.checked)}
                className="rounded border-slate-400"
              />
              <span>Requiere marca blanca, dominio propio y Moodle / Canvas LTI 1.3</span>
            </label>
          </div>

          <div className="lg:col-span-3 p-5 rounded-lg bg-canvas dark:bg-night border border-line dark:border-night-line space-y-2">
            <p className="text-xs text-muted dark:text-slate-400">Plan recomendado</p>
            <p className="font-display text-xl font-bold text-ink dark:text-white">
              {recommendedPlan.label}
            </p>
            <p className="font-mono tabular-nums text-xs text-brand dark:text-brand-sky">
              S/ {recommendedPlan.pricePenMonthly.toLocaleString('es-PE')} / mes · hasta {recommendedPlan.maxParticipantsPerRoom} asistentes
            </p>
          </div>
        </div>

        {/* Full Feature Matrix */}
        <div className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-line dark:border-night-line flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-ink dark:text-white">
              Comparativa técnica de cuotas y capacidades
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('seguridad')}
              className="text-xs font-semibold text-brand dark:text-brand-sky hover:underline cursor-pointer"
            >
              Ver detalles de seguridad
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs sm:text-sm">
              <thead className="bg-canvas dark:bg-night text-muted dark:text-slate-400 border-b border-line dark:border-night-line">
                <tr>
                  <th className="py-3.5 px-6 font-semibold">Capacidad</th>
                  {allPlans.map((p) => (
                    <th key={p.tier} className="py-3.5 px-4 font-semibold text-ink dark:text-white">
                      {p.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft dark:divide-night-line">
                <tr>
                  <td className="py-3 px-6 font-medium">Participantes máximos por sala</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4 font-mono tabular-nums">{p.maxParticipantsPerRoom.toLocaleString('es-PE')}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium">Duración máxima por sesión</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4 font-mono tabular-nums">{p.maxDurationMinutes} min</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium">Minutos-participante al mes</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4 font-mono tabular-nums">{p.monthlyParticipantMinutes.toLocaleString('es-PE')}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium">Almacenamiento de grabaciones</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4 font-mono tabular-nums">{p.storageGb >= 1000 ? '1 TB' : `${p.storageGb} GB`}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium">Marca blanca y dominio propio</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4">{p.allowWhiteLabel ? 'Incluido' : 'No'}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium">Integración LTI 1.3 (Moodle / Canvas)</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4">{p.allowLti ? 'Incluido' : 'No'}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium">Clave obligatoria en todas las salas</td>
                  {allPlans.map((p) => (
                    <td key={p.tier} className="py-3 px-4 font-medium text-brand dark:text-brand-sky">Incluido</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <QuickJoinBand
        locale={locale}
        globalError={globalError}
        onOpenAuth={onOpenAuth}
        onQuickJoin={onQuickJoin}
      />
    </div>
  );
}
