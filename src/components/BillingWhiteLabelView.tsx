import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  CreditCard,
  FileText,
  Globe,
  Lock,
  Palette,
  Printer,
  Receipt,
  Search,
  ShieldCheck,
  Smartphone,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  computePeruvianTaxBreakdown,
  detectCardBrand,
  formatCardNumberInput,
  validatePeruTaxDocument,
} from '../shared/rules';
import type { InvoiceRecord, Organization, PlanQuota, PlanTier } from '../shared/types';

interface BillingData {
  plans: PlanQuota[];
  currentPlan: PlanTier;
  usage: {
    usedMinutes: number;
    usedStorageGb: number;
    minutesPct: number;
    storagePct: number;
    quota: PlanQuota;
  };
  invoices: InvoiceRecord[];
}

interface BillingWhiteLabelViewProps {
  org: Organization;
  billing: BillingData | null;
  onOrgUpdated: (org: Organization) => void;
  onRefresh: () => void;
}

type BillingSubTab = 'plans' | 'brand' | 'invoices';

const PLAN_AUDIENCE: Record<PlanTier, string> = {
  free: 'Equipos pequeños y pruebas iniciales',
  pro: 'Docentes, consultoras y pymes',
  institutional: 'Colegios, universidades y empresas',
  custom: 'Infraestructura dedicada y alto tráfico',
};

const PAYMENT_LABELS: Record<'yape' | 'plin' | 'tarjeta' | 'transferencia', string> = {
  yape: 'Yape',
  plin: 'Plin',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
};

const ACCENT_PRESETS = [
  { hex: '#0866f5', name: 'Odisea Blue' },
  { hex: '#0f766e', name: 'Esmeralda' },
  { hex: '#4338ca', name: 'Índigo' },
  { hex: '#be123c', name: 'Carmesí' },
  { hex: '#b45309', name: 'Ámbar' },
  { hex: '#0f172a', name: 'Pizarra' },
];

const RETENTION_PRESETS = [30, 90, 180, 365];

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68 ? '#0f172a' : '#ffffff';
}

function DeterministicQrSvg({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const grid: boolean[][] = Array.from({ length: 21 }, () => Array(21).fill(false));
    const paintFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || center;
        }
      }
    };
    paintFinder(0, 0);
    paintFinder(0, 14);
    paintFinder(14, 0);

    for (let r = 0; r < 21; r += 1) {
      for (let c = 0; c < 21; c += 1) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= 13;
        const inBottomLeft = r >= 13 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        grid[r][c] = (hash >>> 3) % 2 === 0;
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg
      viewBox="0 0 21 21"
      className="w-24 h-24 rounded-lg bg-white p-1.5 border border-line shrink-0"
      aria-label="Código QR de pago"
    >
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null,
        ),
      )}
    </svg>
  );
}

export function BillingWhiteLabelView({
  org,
  billing,
  onOrgUpdated,
  onRefresh,
}: BillingWhiteLabelViewProps) {
  const [subTab, setSubTab] = useState<BillingSubTab>('plans');

  // White-label state
  const [brandName, setBrandName] = useState(org.name);
  const [accentColor, setAccentColor] = useState(org.accentColor || '#0866f5');
  const [customDomain, setCustomDomain] = useState(org.customDomain || '');
  const [logoUrl, setLogoUrl] = useState(org.logoUrl || '');
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const [hideBrand, setHideBrand] = useState(org.hideOdiseaBrand);
  const [retentionDays, setRetentionDays] = useState(org.retentionDays);
  const [ssoEnabled, setSsoEnabled] = useState(org.ssoEnabled);
  const [savingBrand, setSavingBrand] = useState(false);
  const [wlStatus, setWlStatus] = useState<string | null>(null);
  const [wlError, setWlError] = useState<string | null>(null);

  // Peru Checkout state
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>(org.plan === 'free' ? 'pro' : org.plan);
  const [paymentMethod, setPaymentMethod] = useState<'tarjeta' | 'yape' | 'plin' | 'transferencia'>('yape');
  const [documentType, setDocumentType] = useState<'Boleta' | 'Factura'>('Factura');
  const [rucOrDni, setRucOrDni] = useState('');
  const [legalName, setLegalName] = useState(org.name);
  const [walletRef, setWalletRef] = useState('');
  const [transferOp, setTransferOp] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState(org.name);

  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [lastInvoice, setLastInvoice] = useState<InvoiceRecord | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Invoices filter state
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | 'Factura' | 'Boleta'>('all');
  const [invoiceSearch, setInvoiceSearch] = useState('');

  const activeQuota = billing?.plans.find((p) => p.tier === selectedPlan) || null;
  const totalPen = activeQuota?.pricePenMonthly ?? 0;
  const taxBreakdown = computePeruvianTaxBreakdown(totalPen);
  const docValidation = validatePeruTaxDocument(documentType, rucOrDni);
  const cardBrand = detectCardBrand(cardNumber);

  const isFreeStay = Boolean(billing && billing.currentPlan === 'free' && selectedPlan === 'free');
  const isDowngradeToFree = Boolean(billing && billing.currentPlan !== 'free' && selectedPlan === 'free');
  const currentPlanInfo = billing?.plans.find((p) => p.tier === billing.currentPlan) || null;

  const filteredInvoices = useMemo(() => {
    const list = billing?.invoices || [];
    const q = invoiceSearch.trim().toLowerCase();
    return list.filter((inv) => {
      if (invoiceFilter !== 'all' && inv.documentType !== invoiceFilter) return false;
      if (!q) return true;
      return (
        inv.number.toLowerCase().includes(q) ||
        inv.rucOrDni.toLowerCase().includes(q) ||
        inv.plan.toLowerCase().includes(q)
      );
    });
  }, [billing?.invoices, invoiceFilter, invoiceSearch]);

  function copyWithFeedback(key: string, value: string) {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  }

  async function handleSaveWhiteLabel(e: React.FormEvent) {
    e.preventDefault();
    setWlError(null);
    setWlStatus(null);
    setSavingBrand(true);
    try {
      const res = await apiFetch<{ organization: Organization }>('/api/org/settings', {
        method: 'PUT',
        body: JSON.stringify({
          name: brandName,
          accentColor,
          customDomain: customDomain.trim() || null,
          logoUrl: logoUrl.trim() || null,
          hideOdiseaBrand: hideBrand,
          retentionDays: Number(retentionDays),
          ssoEnabled,
        }),
      });
      onOrgUpdated(res.organization);
      setWlStatus('Identidad visual, dominio y políticas de conservación actualizadas.');
    } catch (err: any) {
      setWlError(err.message);
    } finally {
      setSavingBrand(false);
    }
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setPayError(null);

    if (isFreeStay) {
      setSelectedPlan('pro');
      return;
    }

    if (!isDowngradeToFree) {
      if (!docValidation.valid) {
        setPayError(docValidation.reason || 'Verifica tu RUC o DNI antes de continuar.');
        return;
      }
      if (paymentMethod === 'tarjeta') {
        const cleanCard = cardNumber.replace(/\D/g, '');
        if (cleanCard.length < 15) {
          setPayError('Ingresa un número de tarjeta válido (15 o 16 dígitos).');
          return;
        }
        if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry.trim())) {
          setPayError('Ingresa la fecha de vencimiento en formato MM/AA.');
          return;
        }
        if (!/^\d{3,4}$/.test(cardCvv.trim())) {
          setPayError('Ingresa el código CVV de 3 o 4 dígitos.');
          return;
        }
      }
    }

    setPaying(true);
    try {
      const res = await apiFetch<{ invoice: InvoiceRecord }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({
          plan: selectedPlan,
          paymentMethod,
          documentType,
          rucOrDni: isDowngradeToFree ? '' : docValidation.digits,
        }),
      });
      setLastInvoice(res.invoice);
      setCardCvv('');
      onRefresh();
    } catch (err: any) {
      setPayError(err.message);
    } finally {
      setPaying(false);
    }
  }

  const previewBrandLabel = brandName.trim() || org.name;
  const previewDomainLabel = customDomain.trim().replace(/^https?:\/\//, '') || 'meet.odiseacloud.pe';
  const btnContrastText = getContrastText(accentColor);

  return (
    <div className="space-y-6">
      {/* Executive Header & Segmented Sub-Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2 border-b border-line-soft dark:border-night-line">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink dark:text-white tracking-tight">
            Planes, facturación Perú y marca blanca
          </h1>
          <p className="text-sm text-muted dark:text-slate-400 mt-1">
            Suscripción en soles (PEN) <span aria-hidden="true">·</span> Emisión electrónica SUNAT{' '}
            <span aria-hidden="true">·</span> Estudio visual de marca propia
          </p>
        </div>

        {/* Clean Segmented Sub-Tabs */}
        <div
          role="tablist"
          aria-label="Secciones de planes y marca"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-lg border border-line dark:border-night-line bg-canvas dark:bg-night-1 w-full lg:w-fit"
        >
          {(
            [
              { id: 'plans', label: 'Planes y Pasarela', icon: CreditCard },
              { id: 'brand', label: 'Marca Blanca', icon: Palette },
              {
                id: 'invoices',
                label: `Comprobantes${billing?.invoices.length ? ` (${billing.invoices.length})` : ''}`,
                icon: Receipt,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-night-3 text-brand dark:text-white shadow-xs'
                    : 'text-muted dark:text-slate-400 hover:text-ink dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top 3-Column Subscription & Usage Telemetry Strip */}
      {billing && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted dark:text-slate-400">Suscripción vigente</span>
              <span className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">Activa</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-display text-xl font-bold text-ink dark:text-white">
                {currentPlanInfo?.label || org.plan}
              </p>
              <p className="font-mono tabular-nums text-sm font-bold text-brand dark:text-brand-sky">
                S/ {(currentPlanInfo?.pricePenMonthly ?? 0).toLocaleString('es-PE')}/mes
              </p>
            </div>
            <p className="text-[12px] text-muted dark:text-slate-400 tabular-nums">
              Hasta {(currentPlanInfo?.maxParticipantsPerRoom ?? 25).toLocaleString('es-PE')} asistentes/sala{' '}
              <span aria-hidden="true">·</span> {org.hideOdiseaBrand ? 'Marca propia' : 'Marca Odisea Live'}
            </p>
          </div>

          <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-muted dark:text-slate-400">Minutos / mes</span>
              <span className="font-mono tabular-nums text-xs font-semibold text-ink dark:text-white">
                {billing.usage.usedMinutes.toLocaleString('es-PE')} /{' '}
                {billing.usage.quota.monthlyParticipantMinutes.toLocaleString('es-PE')} ({billing.usage.minutesPct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-brand-soft dark:bg-night-1 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  billing.usage.minutesPct >= 95
                    ? 'bg-red-600'
                    : billing.usage.minutesPct >= 80
                      ? 'bg-amber-500'
                      : 'bg-brand'
                }`}
                style={{ width: `${Math.max(2, billing.usage.minutesPct)}%` }}
              />
            </div>
            <p className="text-[12px] text-muted dark:text-slate-400 tabular-nums">
              {Math.max(0, billing.usage.quota.monthlyParticipantMinutes - billing.usage.usedMinutes).toLocaleString('es-PE')} min disponibles
            </p>
          </div>

          <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-muted dark:text-slate-400">Nube y retención</span>
              <span className="font-mono tabular-nums text-xs font-semibold text-ink dark:text-white">
                {billing.usage.usedStorageGb} GB / {billing.usage.quota.storageGb} GB ({billing.usage.storagePct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-brand-soft dark:bg-night-1 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  billing.usage.storagePct >= 95
                    ? 'bg-red-600'
                    : billing.usage.storagePct >= 80
                      ? 'bg-amber-500'
                      : 'bg-[#0ea5e9]'
                }`}
                style={{ width: `${Math.max(2, billing.usage.storagePct)}%` }}
              />
            </div>
            <p className="text-[12px] text-muted dark:text-slate-400 tabular-nums">
              Resguardo Ley 29733: {org.retentionDays} días{' '}
              <span aria-hidden="true">·</span> {org.customDomain || 'Dominio estándar'}
            </p>
          </div>
        </div>
      )}

      {/* TAB 1: PLANS & PERU CHECKOUT GATEWAY */}
      {subTab === 'plans' && billing && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: 4-Plan Comparison Matrix */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {billing.plans.map((p) => {
              const isCurrent = p.tier === billing.currentPlan;
              const isSelected = p.tier === selectedPlan;
              const isPopular = p.tier === 'pro';
              const storageDisplay = p.storageGb >= 1000 ? '1 TB' : `${p.storageGb} GB`;

              return (
                <button
                  key={p.tier}
                  type="button"
                  onClick={() => {
                    setSelectedPlan(p.tier);
                    setPayError(null);
                  }}
                  aria-pressed={isSelected}
                  className={`text-left p-5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'border-brand bg-canvas dark:bg-night-2 ring-1 ring-brand'
                      : 'border-line dark:border-night-line bg-white dark:bg-night-2 hover:border-brand-line dark:hover:border-night-line-strong'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-base text-ink dark:text-white">
                        {p.label}
                      </span>
                      {isCurrent ? (
                        <span className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Plan actual
                        </span>
                      ) : isPopular ? (
                        <span className="text-[12px] font-semibold text-brand dark:text-brand-sky">
                          Recomendado
                        </span>
                      ) : null}
                    </div>

                    <p className="text-xs text-muted dark:text-slate-400 mt-1">
                      {PLAN_AUDIENCE[p.tier]}
                    </p>

                    <div className="mt-3.5 pt-3.5 border-t border-line-soft dark:border-night-line flex items-baseline justify-between gap-2">
                      <p className="font-mono tabular-nums text-2xl font-bold text-ink dark:text-white">
                        S/ {p.pricePenMonthly.toLocaleString('es-PE')}
                        <span className="text-xs font-sans font-normal text-muted dark:text-slate-400">
                          {' '}
                          / mes
                        </span>
                      </p>
                      <span className="text-[12px] text-muted dark:text-slate-400">
                        {p.pricePenMonthly === 0 ? 'Sin costo' : 'IGV incluido'}
                      </span>
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-body dark:text-slate-300">
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="tabular-nums">
                          Hasta <strong>{p.maxParticipantsPerRoom.toLocaleString('es-PE')}</strong> participantes/sala
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="tabular-nums">
                          <strong>{p.monthlyParticipantMinutes.toLocaleString('es-PE')}</strong> min/mes · {storageDisplay} nube
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 ${
                            p.allowWhiteLabel
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span>
                          {p.allowWhiteLabel ? 'Marca blanca + LTI 1.3 incluidos' : 'Marca estándar Odisea Live'}
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="mt-4 pt-3 border-t border-line-soft dark:border-night-line flex items-center justify-between text-xs font-semibold">
                    <span className={isSelected ? 'text-brand dark:text-brand-sky' : 'text-muted dark:text-slate-400'}>
                      {isSelected ? 'Seleccionado en pasarela' : 'Seleccionar plan'}
                    </span>
                    <ArrowRight
                      className={`w-3.5 h-3.5 transition-transform ${
                        isSelected ? 'text-brand dark:text-brand-sky translate-x-0.5' : 'text-slate-400'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Enterprise Peruvian Checkout Form */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 overflow-hidden"
          >
            <div className="px-5 py-4 bg-canvas dark:bg-night-1 border-b border-line-soft dark:border-night-line flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-ink dark:text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
                  <span className="truncate">Pasarela de pago Perú</span>
                </h2>
                <p className="text-[12px] text-muted dark:text-slate-400 mt-0.5">
                  Activación inmediata · Emisión SUNAT automática
                </p>
              </div>
              {activeQuota && (
                <div className="text-right shrink-0">
                  <p className="text-[12px] font-medium text-muted dark:text-slate-400">{activeQuota.label}</p>
                  <p className="font-mono tabular-nums text-base font-bold text-brand dark:text-brand-sky">
                    S/ {totalPen.toFixed(2)}
                  </p>
                </div>
              )}
            </div>

            <div className="p-5 space-y-5">
              {payError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-700 dark:text-red-300"
                >
                  {payError}
                </div>
              )}

              {lastInvoice && (
                <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-emerald-800 dark:text-emerald-200">
                      <p className="font-semibold">
                        Pago confirmado · {lastInvoice.documentType} {lastInvoice.number}
                      </p>
                      <p className="text-[12px] opacity-90 mt-0.5">
                        Plan actualizado a <span className="uppercase font-semibold">{lastInvoice.plan}</span>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewInvoice(lastInvoice)}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      Ver recibo
                    </button>
                  </div>
                  {lastInvoice.plan !== 'free' && (
                    <button
                      type="button"
                      onClick={() => setSubTab('brand')}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      <span>Configurar tu marca blanca ahora</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {isFreeStay ? (
                <div className="py-6 px-4 rounded-lg bg-canvas dark:bg-night-1 border border-line-soft dark:border-night-line text-center space-y-3">
                  <ShieldCheck className="w-8 h-8 text-brand dark:text-brand-sky mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-ink dark:text-white">
                      Tu organización ya usa el plan Gratuito
                    </p>
                    <p className="text-xs text-muted dark:text-slate-400">
                      Incluye hasta 25 participantes/sala y 2,500 min al mes sin costo. Selecciona un plan superior para desbloquear marca blanca y LTI 1.3.
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Seleccionar Profesional (S/ 149 / mes)
                  </button>
                </div>
              ) : isDowngradeToFree ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-canvas dark:bg-night-1 border border-line-soft dark:border-night-line space-y-1.5 text-xs">
                    <p className="font-semibold text-ink dark:text-white">Cambio al plan Gratuito (S/ 0.00)</p>
                    <p className="text-muted dark:text-slate-400">
                      No requiere pago ni comprobante adicional. Tus límites pasarán a 25 participantes por sala y 2 GB de nube.
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={paying}
                    className="w-full py-2.5 px-4 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {paying ? 'Aplicando cambio...' : 'Confirmar cambio al plan Gratuito'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Step 1: Payment Method */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-ink dark:text-white">1. Medio de pago</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'yape', title: 'Yape', sub: 'QR inmediato', badge: 'Y', color: 'bg-[#742384]' },
                          { id: 'plin', title: 'Plin', sub: 'QR / Celular', badge: 'P', color: 'bg-[#00a8b5]' },
                          { id: 'tarjeta', title: 'Tarjeta', sub: 'Visa · MC · Amex', badge: 'C', color: 'bg-brand' },
                          { id: 'transferencia', title: 'Transferencia', sub: 'BCP · BBVA · CCI', badge: 'B', color: 'bg-[#1e3a5f]' },
                        ] as const
                      ).map((m) => {
                        const active = paymentMethod === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setPaymentMethod(m.id);
                              setPayError(null);
                            }}
                            aria-pressed={active}
                            className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                              active
                                ? 'border-brand bg-canvas dark:bg-night-3 ring-1 ring-brand'
                                : 'border-line dark:border-night-line bg-white dark:bg-night-1 hover:border-brand-line'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg ${m.color} text-white font-display font-bold text-xs flex items-center justify-center shrink-0`}
                            >
                              {m.id === 'tarjeta' ? (
                                <CreditCard className="w-3.5 h-3.5" />
                              ) : m.id === 'transferencia' ? (
                                <Building2 className="w-3.5 h-3.5" />
                              ) : (
                                m.badge
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-ink dark:text-white truncate">{m.title}</p>
                              <p className="text-[12px] text-muted dark:text-slate-400 truncate">{m.sub}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Method-Specific Details */}
                  {(paymentMethod === 'yape' || paymentMethod === 'plin') && (
                    <div className="p-3.5 rounded-lg bg-canvas dark:bg-night-1 border border-line dark:border-night-line space-y-3">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
                        <DeterministicQrSvg seed={`odisea-${paymentMethod}-${selectedPlan}-${totalPen}`} />
                        <div className="space-y-1.5 text-xs min-w-0 flex-1">
                          <p className="font-semibold text-ink dark:text-white flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5 text-brand dark:text-brand-sky" />
                            <span>Escanea con {PAYMENT_LABELS[paymentMethod]}</span>
                          </p>
                          <p className="text-muted dark:text-slate-400">
                            Titular: <strong className="text-ink dark:text-slate-200">OdiseaCloud S.A.C.</strong>
                          </p>
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums font-semibold text-ink dark:text-white">
                              948 210 390
                            </span>
                            <button
                              type="button"
                              onClick={() => copyWithFeedback('wallet', '948210390')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-brand-line dark:border-night-line-strong bg-white dark:bg-night-3 text-[12px] font-medium text-brand dark:text-brand-sky cursor-pointer"
                            >
                              {copiedKey === 'wallet' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedKey === 'wallet' ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>
                          <p className="font-mono tabular-nums text-[12px] text-brand dark:text-brand-sky font-semibold">
                            Monto exacto: S/ {totalPen.toFixed(2)}
                          </p>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="wallet-ref"
                          className="block text-[12px] font-medium text-body dark:text-slate-300 mb-1"
                        >
                          Nro. de operación o celular {PAYMENT_LABELS[paymentMethod]} (opcional)
                        </label>
                        <input
                          id="wallet-ref"
                          type="text"
                          value={walletRef}
                          onChange={(e) => setWalletRef(e.target.value)}
                          placeholder="Ej. OP-482910 o 987654321"
                          className="w-full px-3 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'tarjeta' && (
                    <div className="p-3.5 rounded-lg bg-canvas dark:bg-night-1 border border-line dark:border-night-line space-y-3 text-xs">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="card-number" className="font-medium text-body dark:text-slate-300">
                            Número de tarjeta
                          </label>
                          <span className="font-mono text-[12px] font-semibold text-brand dark:text-brand-sky">
                            {cardBrand}
                          </span>
                        </div>
                        <input
                          id="card-number"
                          type="text"
                          inputMode="numeric"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                          placeholder="4532 0000 0000 0000"
                          className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 font-mono tabular-nums"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="card-exp" className="block font-medium text-body dark:text-slate-300 mb-1">
                            Vencimiento
                          </label>
                          <input
                            id="card-exp"
                            type="text"
                            maxLength={5}
                            value={cardExpiry}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/\D/g, '').slice(0, 4);
                              setCardExpiry(raw.length > 2 ? `${raw.slice(0, 2)}/${raw.slice(2)}` : raw);
                            }}
                            placeholder="MM/AA"
                            className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="card-cvv" className="block font-medium text-body dark:text-slate-300 mb-1">
                            CVV
                          </label>
                          <input
                            id="card-cvv"
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="•••"
                            className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 font-mono tabular-nums"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="card-holder" className="block font-medium text-body dark:text-slate-300 mb-1">
                          Nombre del titular
                        </label>
                        <input
                          id="card-holder"
                          type="text"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value)}
                          placeholder="Como figura en la tarjeta"
                          className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2"
                        />
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'transferencia' && (
                    <div className="p-3.5 rounded-lg bg-canvas dark:bg-night-1 border border-line dark:border-night-line space-y-2.5 text-xs">
                      <p className="font-semibold text-ink dark:text-white">
                        Cuentas corrientes Soles — OdiseaCloud S.A.C. (RUC 20612849103)
                      </p>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 py-1.5 border-b border-line-soft dark:border-night-line">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink dark:text-slate-200">BCP Soles</p>
                            <p className="font-mono tabular-nums text-[12px] text-muted dark:text-slate-400 truncate">
                              CCI 002-194-002849103045-19
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyWithFeedback('bcp', '00219400284910304519')}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-brand-line dark:border-night-line-strong bg-white dark:bg-night-3 text-[12px] font-medium text-brand dark:text-brand-sky cursor-pointer"
                          >
                            {copiedKey === 'bcp' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'bcp' ? 'Copiado' : 'Copiar CCI'}</span>
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink dark:text-slate-200">BBVA Soles</p>
                            <p className="font-mono tabular-nums text-[12px] text-muted dark:text-slate-400 truncate">
                              CCI 011-184-000100048291-52
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyWithFeedback('bbva', '01118400010004829152')}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-brand-line dark:border-night-line-strong bg-white dark:bg-night-3 text-[12px] font-medium text-brand dark:text-brand-sky cursor-pointer"
                          >
                            {copiedKey === 'bbva' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'bbva' ? 'Copiado' : 'Copiar CCI'}</span>
                          </button>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="transfer-op" className="block text-[12px] font-medium text-body dark:text-slate-300 mb-1">
                          Número de operación bancaria
                        </label>
                        <input
                          id="transfer-op"
                          type="text"
                          value={transferOp}
                          onChange={(e) => setTransferOp(e.target.value)}
                          placeholder="Ej. 00491827"
                          className="w-full px-3 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {/* Step 3: SUNAT Electronic Billing Document */}
                  <div className="space-y-3 pt-1 border-t border-line-soft dark:border-night-line">
                    <p className="text-xs font-semibold text-ink dark:text-white pt-2">
                      2. Comprobante electrónico (SUNAT)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label htmlFor="doc-type" className="block text-body dark:text-slate-300 mb-1">
                          Tipo de comprobante
                        </label>
                        <select
                          id="doc-type"
                          value={documentType}
                          onChange={(e) => {
                            setDocumentType(e.target.value as 'Boleta' | 'Factura');
                            setPayError(null);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-ink dark:text-white"
                        >
                          <option value="Factura">Factura (RUC)</option>
                          <option value="Boleta">Boleta (DNI)</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ruc-dni" className="block text-body dark:text-slate-300 mb-1">
                          {documentType === 'Factura' ? 'RUC (11 dígitos)' : 'DNI (8 dígitos)'}
                        </label>
                        <input
                          id="ruc-dni"
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={documentType === 'Factura' ? 11 : 8}
                          value={rucOrDni}
                          onChange={(e) => {
                            const maxLen = documentType === 'Factura' ? 11 : 8;
                            setRucOrDni(e.target.value.replace(/\D/g, '').slice(0, maxLen));
                            setPayError(null);
                          }}
                          placeholder={documentType === 'Factura' ? '20612849103' : '71234567'}
                          className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="text-xs">
                      <label htmlFor="legal-name" className="block text-body dark:text-slate-300 mb-1">
                        {documentType === 'Factura' ? 'Razón social' : 'Nombre completo'}
                      </label>
                      <input
                        id="legal-name"
                        type="text"
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        placeholder={org.name}
                        className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1"
                      />
                    </div>
                  </div>

                  {/* Step 4: IGV Fiscal Breakdown & CTA */}
                  <div className="pt-3 border-t border-line-soft dark:border-night-line space-y-2 text-xs">
                    <div className="flex justify-between text-muted dark:text-slate-400">
                      <span>Base imponible ({activeQuota?.label})</span>
                      <span className="font-mono tabular-nums">S/ {taxBreakdown.subtotalPen.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-muted dark:text-slate-400">
                      <span>IGV (18%)</span>
                      <span className="font-mono tabular-nums">S/ {taxBreakdown.igvPen.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-baseline pt-2 border-t border-line-soft dark:border-night-line text-sm font-bold text-ink dark:text-white">
                      <span>Total mensual</span>
                      <span className="font-mono tabular-nums text-base">S/ {taxBreakdown.totalPen.toFixed(2)}</span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={paying}
                    className="w-full py-3 px-4 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors flex items-center justify-center gap-2"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      {paying
                        ? 'Procesando pago...'
                        : `Pagar S/ ${taxBreakdown.totalPen.toFixed(2)} con ${PAYMENT_LABELS[paymentMethod]}`}
                    </span>
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: INTERACTIVE WHITE-LABEL STUDIO + LIVE PORTAL PREVIEW */}
      {subTab === 'brand' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: White-Label Controls */}
          <form
            onSubmit={handleSaveWhiteLabel}
            className="lg:col-span-7 p-5 sm:p-6 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-6"
          >
            <div>
              <h2 className="font-display text-base font-bold text-ink dark:text-white flex items-center gap-2">
                <Palette className="w-4 h-4 text-brand dark:text-brand-sky" />
                <span>Estudio de marca blanca y dominio propio</span>
              </h2>
              <p className="text-xs text-muted dark:text-slate-400 mt-1">
                Personaliza el logotipo, color corporativo, dominio CNAME y políticas de privacidad (Ley 29733 Perú).
              </p>
            </div>

            {org.plan === 'free' && (
              <div className="p-3.5 rounded-lg bg-canvas dark:bg-night-3 border border-brand-line dark:border-night-line-strong flex flex-wrap items-center justify-between gap-3 text-xs">
                <p className="text-ink dark:text-slate-200">
                  Previsualiza aquí tu identidad visual. El ocultamiento total de marca aplica desde el plan <strong>Profesional</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan('pro');
                    setSubTab('plans');
                  }}
                  className="font-semibold text-brand dark:text-brand-sky hover:underline whitespace-nowrap cursor-pointer"
                >
                  Actualizar plan →
                </button>
              </div>
            )}

            {wlError && (
              <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-700 dark:text-red-300">
                {wlError}
              </div>
            )}
            {wlStatus && (
              <div role="status" className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                {wlStatus}
              </div>
            )}

            {/* Brand Name & Logo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label htmlFor="wl-name" className="block font-semibold text-ink dark:text-white mb-1.5">
                  Nombre visible de marca
                </label>
                <input
                  id="wl-name"
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1"
                />
              </div>

              <div>
                <label htmlFor="wl-logo" className="block font-semibold text-ink dark:text-white mb-1.5">
                  URL de logotipo (PNG / SVG)
                </label>
                <input
                  id="wl-logo"
                  type="url"
                  value={logoUrl}
                  onChange={(e) => {
                    setLogoUrl(e.target.value);
                    setLogoPreviewError(false);
                  }}
                  placeholder="https://tuempresa.pe/logo.png"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1"
                />
              </div>
            </div>

            {/* Accent Color Swatches + Custom Color */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="wl-color" className="font-semibold text-ink dark:text-white">
                  Color principal de acento
                </label>
                <span className="font-mono text-muted dark:text-slate-400 uppercase">{accentColor}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {ACCENT_PRESETS.map((preset) => {
                  const selected = accentColor.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setAccentColor(preset.hex)}
                      aria-label={`Usar color ${preset.name}`}
                      title={preset.name}
                      className={`w-8 h-8 rounded-full transition-transform cursor-pointer flex items-center justify-center ${
                        selected ? 'ring-2 ring-offset-2 ring-brand dark:ring-offset-night-2 scale-105' : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  );
                })}

                <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 cursor-pointer">
                  <input
                    id="wl-color"
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                  />
                  <span className="text-[12px] font-medium text-body dark:text-slate-300">Personalizado</span>
                </label>
              </div>
            </div>

            {/* Custom Domain + DNS Helper */}
            <div className="space-y-2 text-xs pt-2 border-t border-line-soft dark:border-night-line">
              <label htmlFor="wl-domain" className="block font-semibold text-ink dark:text-white">
                Dominio personalizado (CNAME)
              </label>
              <input
                id="wl-domain"
                type="text"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="aulas.tuinstitucion.edu.pe"
                className="w-full px-3.5 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 font-mono"
              />
              <div className="p-3 rounded-lg bg-canvas dark:bg-night-1 border border-line dark:border-night-line flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="text-muted dark:text-slate-400">
                  Registro DNS requerido:{' '}
                  <span className="font-mono text-ink dark:text-slate-200 font-semibold">
                    CNAME → edge.odisealive.pe
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyWithFeedback('cname', 'edge.odisealive.pe')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-brand-line dark:border-night-line-strong bg-white dark:bg-night-3 font-medium text-brand dark:text-brand-sky cursor-pointer"
                >
                  {copiedKey === 'cname' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'cname' ? 'Copiado' : 'Copiar destino'}</span>
                </button>
              </div>
            </div>

            {/* Data Retention (Ley 29733 Peru) */}
            <div className="space-y-2 text-xs pt-2 border-t border-line-soft dark:border-night-line">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="wl-retention" className="font-semibold text-ink dark:text-white">
                  Conservación de grabaciones (días — Ley 29733 Perú)
                </label>
                <div className="flex items-center gap-1.5">
                  {RETENTION_PRESETS.map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setRetentionDays(days)}
                      className={`px-2 py-1 rounded-lg text-[12px] font-mono tabular-nums cursor-pointer transition-colors ${
                        retentionDays === days
                          ? 'bg-brand text-white font-semibold'
                          : 'bg-canvas dark:bg-night-1 text-muted dark:text-slate-400 hover:text-ink'
                      }`}
                    >
                      {days}d
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="wl-retention"
                type="number"
                min={7}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="w-full sm:w-44 px-3.5 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 font-mono tabular-nums"
              />
            </div>

            {/* Modern Switches */}
            <div className="space-y-3 pt-2 border-t border-line-soft dark:border-night-line text-xs">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-ink dark:text-white">Ocultar marca &quot;Odisea Live&quot;</p>
                  <p className="text-[12px] text-muted dark:text-slate-400">
                    Muestra tu propio nombre y logotipo en salas, correos e invitaciones.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideBrand}
                  aria-label="Ocultar marca Odisea Live"
                  onClick={() => setHideBrand((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    hideBrand ? 'bg-brand' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      hideBrand ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-ink dark:text-white">Inicio de Sesión Único (SSO SAML / OIDC)</p>
                  <p className="text-[12px] text-muted dark:text-slate-400">
                    Permite acceder con Google Workspace, Azure AD o Okta corporativo.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ssoEnabled}
                  aria-label="Habilitar Inicio de Sesión Único SSO"
                  onClick={() => setSsoEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    ssoEnabled ? 'bg-brand' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      ssoEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingBrand}
              className="px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              {savingBrand ? 'Guardando cambios...' : 'Guardar configuración de marca'}
            </button>
          </form>

          {/* Right: Live Brand Portal Preview */}
          <div className="lg:col-span-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 overflow-hidden">
            <div className="px-5 py-3.5 bg-canvas dark:bg-night-1 border-b border-line-soft dark:border-night-line flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink dark:text-white">Vista previa en vivo</span>
              <span className="text-[12px] text-muted dark:text-slate-400">Así ven tu portal los asistentes</span>
            </div>

            <div className="p-5 space-y-4">
              {/* Simulated Browser Frame */}
              <div className="rounded-lg border border-line dark:border-night-line-strong overflow-hidden bg-canvas dark:bg-night">
                {/* Address Bar */}
                <div className="px-3 py-2 bg-canvas dark:bg-night-2 border-b border-line dark:border-night-line-strong flex items-center gap-2 text-[12px] text-muted dark:text-slate-300">
                  <Globe className="w-3.5 h-3.5 text-brand dark:text-brand-sky shrink-0" />
                  <span className="font-mono truncate">https://{previewDomainLabel}/sala/ODI-402</span>
                </div>

                {/* Portal Header */}
                <div className="px-4 py-3 bg-white dark:bg-night-1 border-b border-line-soft dark:border-night-line flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {logoUrl.trim() && !logoPreviewError ? (
                      <img
                        src={logoUrl.trim()}
                        alt={previewBrandLabel}
                        referrerPolicy="no-referrer"
                        onError={() => setLogoPreviewError(true)}
                        className="w-7 h-7 rounded-lg object-contain bg-white border border-line-soft shrink-0"
                      />
                    ) : (
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 font-display font-bold text-xs"
                        style={{ backgroundColor: accentColor, color: btnContrastText }}
                      >
                        <Video className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <span className="font-display font-bold text-xs text-ink dark:text-white truncate">
                      {hideBrand ? previewBrandLabel : `${previewBrandLabel} · Odisea Live`}
                    </span>
                  </div>
                  <span
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0"
                    style={{ backgroundColor: `${accentColor}1a`, color: accentColor }}
                  >
                    En vivo
                  </span>
                </div>

                {/* Simulated Join Card */}
                <div className="p-4 space-y-3">
                  <div className="p-3.5 rounded-lg bg-white dark:bg-night-2 border border-line-soft dark:border-night-line space-y-3">
                    <div className="space-y-1">
                      <p className="text-[12px] font-semibold" style={{ color: accentColor }}>
                        {hideBrand ? previewBrandLabel : 'Odisea Live'}
                      </p>
                      <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                        Sesión Ejecutiva · Sala Virtual
                      </h3>
                      <p className="text-[12px] text-muted dark:text-slate-400">
                        Anfitrión: Dirección Académica · Clave verificada
                      </p>
                    </div>

                    <button
                      type="button"
                      tabIndex={-1}
                      className="w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors"
                      style={{ backgroundColor: accentColor, color: btnContrastText }}
                    >
                      Entrar a la sala
                    </button>
                  </div>

                  <p className="text-[12px] text-center text-muted dark:text-slate-400 tabular-nums">
                    Resguardo: {retentionDays} días <span aria-hidden="true">·</span>{' '}
                    {ssoEnabled ? 'SSO corporativo activo' : 'Clave de acceso obligatoria'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SUNAT ELECTRONIC INVOICES LEDGER */}
      {subTab === 'invoices' && billing && (
        <div className="border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 overflow-hidden">
          <div className="px-5 py-4 border-b border-line-soft dark:border-night-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-brand dark:text-brand-sky" />
              <h2 className="font-display text-base font-bold text-ink dark:text-white">
                Historial de comprobantes SUNAT
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-canvas dark:bg-night-1 border border-line dark:border-night-line text-xs">
                {(['all', 'Factura', 'Boleta'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setInvoiceFilter(f)}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      invoiceFilter === f
                        ? 'bg-white dark:bg-night-3 text-brand dark:text-white shadow-2xs'
                        : 'text-muted dark:text-slate-400'
                    }`}
                  >
                    {f === 'all' ? 'Todos' : `${f}s`}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  placeholder="Buscar Nro. o RUC/DNI..."
                  aria-label="Buscar comprobantes"
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-xs w-44"
                />
              </div>
            </div>
          </div>

          {billing.invoices.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <Receipt className="w-8 h-8 text-muted dark:text-slate-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink dark:text-white">
                  Aún no hay comprobantes emitidos
                </p>
                <p className="text-xs text-muted dark:text-slate-400">
                  Cuando actualices a un plan pago con Yape, Plin, tarjeta o transferencia, tu factura o boleta electrónica aparecerá aquí.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('plans')}
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
              >
                Ir a Planes y Pasarela
              </button>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <p className="p-6 text-xs text-center text-muted dark:text-slate-400">
              No se encontraron comprobantes con el filtro aplicado.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-canvas dark:bg-night-1 text-muted dark:text-slate-400 border-b border-line-soft dark:border-night-line">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Comprobante</th>
                    <th className="py-2.5 px-4 font-medium">Fecha</th>
                    <th className="py-2.5 px-4 font-medium">RUC / DNI</th>
                    <th className="py-2.5 px-4 font-medium">Plan</th>
                    <th className="py-2.5 px-4 font-medium">Medio</th>
                    <th className="py-2.5 px-4 font-medium text-right">Importe</th>
                    <th className="py-2.5 px-4 font-medium text-right">Estado</th>
                    <th className="py-2.5 px-4 font-medium text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft dark:divide-night-line">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-canvas dark:hover:bg-night-3/50">
                      <td className="py-2.5 px-4 font-mono font-semibold text-ink dark:text-white whitespace-nowrap">
                        {inv.documentType} {inv.number}
                      </td>
                      <td className="py-2.5 px-4 text-muted dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {new Date(inv.createdAt).toLocaleDateString('es-PE')}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{inv.rucOrDni}</td>
                      <td className="py-2.5 px-4 capitalize">{inv.plan}</td>
                      <td className="py-2.5 px-4">{PAYMENT_LABELS[inv.paymentMethod] || inv.paymentMethod}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-ink dark:text-white">
                        S/ {inv.amountPen.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span>Pagado</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line dark:border-night-line-strong hover:border-brand text-brand dark:text-brand-sky font-medium cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Ver recibo</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable SUNAT Electronic Receipt Modal */}
      {previewInvoice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante electrónico"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 text-ink dark:text-white overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-line-soft dark:border-night-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-brand dark:text-brand-sky" />
                <h3 className="font-display text-sm font-bold">
                  {previewInvoice.documentType === 'Factura' ? 'Factura Electrónica' : 'Boleta Electrónica'}{' '}
                  {previewInvoice.number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                aria-label="Cerrar comprobante"
                className="p-1.5 rounded-lg text-muted hover:bg-brand-soft dark:hover:bg-night-3 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-line-soft dark:border-night-line">
                <div className="space-y-0.5">
                  <p className="font-display font-bold text-sm">ODISEACLOUD S.A.C.</p>
                  <p className="text-muted dark:text-slate-400 font-mono">RUC: 20612849103</p>
                  <p className="text-muted dark:text-slate-400">Av. Javier Prado Este 492, Lima</p>
                </div>
                <DeterministicQrSvg seed={`${previewInvoice.number}-${previewInvoice.rucOrDni}`} />
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <p className="text-muted dark:text-slate-400">Cliente</p>
                  <p className="font-semibold truncate">{legalName || org.name}</p>
                </div>
                <div>
                  <p className="text-muted dark:text-slate-400">
                    {previewInvoice.documentType === 'Factura' ? 'RUC' : 'DNI'}
                  </p>
                  <p className="font-mono tabular-nums font-semibold">{previewInvoice.rucOrDni}</p>
                </div>
                <div>
                  <p className="text-muted dark:text-slate-400">Fecha de emisión</p>
                  <p className="font-mono tabular-nums">
                    {new Date(previewInvoice.createdAt).toLocaleString('es-PE')}
                  </p>
                </div>
                <div>
                  <p className="text-muted dark:text-slate-400">Medio de pago</p>
                  <p className="font-semibold">
                    {PAYMENT_LABELS[previewInvoice.paymentMethod] || previewInvoice.paymentMethod}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-canvas dark:bg-night-1 border border-line-soft dark:border-night-line space-y-1.5">
                {(() => {
                  const invTax = computePeruvianTaxBreakdown(previewInvoice.amountPen);
                  return (
                    <>
                      <div className="flex justify-between">
                        <span>Suscripción mensual Odisea Live ({previewInvoice.plan.toUpperCase()})</span>
                        <span className="font-mono tabular-nums">S/ {invTax.subtotalPen.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-muted dark:text-slate-400">
                        <span>IGV (18%)</span>
                        <span className="font-mono tabular-nums">S/ {invTax.igvPen.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-line dark:border-night-line font-bold text-sm">
                        <span>Total pagado</span>
                        <span className="font-mono tabular-nums">S/ {invTax.totalPen.toFixed(2)}</span>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line dark:border-night-line-strong text-xs font-semibold hover:bg-canvas dark:hover:bg-night-3 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoice(null)}
                  className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
