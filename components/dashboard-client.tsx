"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  BrentSourceMode,
  ChartPeriod,
  DashboardSnapshot,
  ServerHistoryPoint,
  TaxModel
} from "@/lib/types";

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const refreshOptions = [15, 30, 60, 120, 300];
const sourceOptions: Array<{ value: BrentSourceMode; label: string }> = [
  { value: "aggregate", label: "P1 + P2 agrege" },
  { value: "p1", label: "P1 uniquement" },
  { value: "p2", label: "P2 uniquement" }
];
const periodOptions: Array<{ value: ChartPeriod; label: string }> = [
  { value: "5m", label: "5 min" },
  { value: "15m", label: "15 min" },
  { value: "1h", label: "1 h" },
  { value: "1d", label: "1 jour" }
];
const CLIENT_HISTORY_LIMIT = 24;
const CHART_WIDTH = 960;
const CHART_HEIGHT = 360;
const CHART_PAD = { top: 24, right: 86, bottom: 36, left: 18 };

/* ------------------------------------------------------------------ */
/*  Local types                                                        */
/* ------------------------------------------------------------------ */

interface ClientHistoryPoint {
  updatedAt: string;
  brentPriceUsd: number;
  averageTaxRate: number;
  estimatedOilCostPerLiterEur: number;
  sourceMode: BrentSourceMode;
}

/* ------------------------------------------------------------------ */
/*  Formatters                                                         */
/* ------------------------------------------------------------------ */

function fmt$(v: number, c: "USD" | "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: c, maximumFractionDigits: 2 }).format(v);
}
function fmtPct(v: number) {
  return new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 }).format(v);
}
function fmtDate(v: string) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(v));
}
function fmtTime(v: string) {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(v));
}
function fmtSigned$(v: number, c: "USD" | "EUR") {
  return `${v > 0 ? "+" : ""}${fmt$(v, c)}`;
}
function fmtSignedPct(v: number) {
  return `${v > 0 ? "+" : ""}${fmtPct(v)}`;
}
function taxTone(r: number) {
  return r >= 0.6 ? "high" : r >= 0.5 ? "medium" : "low";
}

/* ------------------------------------------------------------------ */
/*  Chart geometry                                                     */
/* ------------------------------------------------------------------ */

interface SeriesLine {
  key: string;
  color: string;
  label: string;
  points: Array<{ x: number; y: number; value: number }>;
  active: boolean;
}

function buildMultiSeriesChart(
  history: ServerHistoryPoint[],
  selectedMode: BrentSourceMode
): {
  series: SeriesLine[];
  yTicks: number[];
  xLabels: Array<{ x: number; label: string }>;
} {
  if (history.length === 0) {
    return { series: [], yTicks: [], xLabels: [] };
  }

  const iW = CHART_WIDTH - CHART_PAD.left - CHART_PAD.right;
  const iH = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;

  const allValues: number[] = [];
  for (const h of history) {
    allValues.push(h.aggregatePriceUsd);
    if (h.p1PriceUsd !== null) allValues.push(h.p1PriceUsd);
    if (h.p2PriceUsd !== null) allValues.push(h.p2PriceUsd);
  }
  const yMin = Math.min(...allValues);
  const yMax = Math.max(...allValues);
  const yRange = yMax - yMin || 1;
  const yPad = yRange * 0.08;
  const effMin = yMin - yPad;
  const effRange = yRange + yPad * 2;

  const t0 = new Date(history[0].timestamp).getTime();
  const tN = new Date(history[history.length - 1].timestamp).getTime();
  const tRange = tN - t0 || 1;

  function xOf(ts: string) {
    return CHART_PAD.left + ((new Date(ts).getTime() - t0) / tRange) * iW;
  }
  function yOf(v: number) {
    return CHART_PAD.top + iH - ((v - effMin) / effRange) * iH;
  }

  const raw: Array<{ key: string; color: string; label: string; extractor: (h: ServerHistoryPoint) => number | null }> = [
    { key: "p1", color: "#c5622d", label: "P1 OilPriceAPI", extractor: (h) => h.p1PriceUsd },
    { key: "p2", color: "#0d5c63", label: "P2 API Ninjas", extractor: (h) => h.p2PriceUsd },
    { key: "aggregate", color: "#d9822b", label: "Agrege", extractor: (h) => h.aggregatePriceUsd }
  ];

  const series: SeriesLine[] = raw
    .map((def) => {
      const pts = history
        .map((h) => {
          const v = def.extractor(h);
          if (v === null) return null;
          return { x: xOf(h.timestamp), y: yOf(v), value: v };
        })
        .filter((p): p is { x: number; y: number; value: number } => p !== null);

      return {
        key: def.key,
        color: def.color,
        label: def.label,
        points: pts,
        active: def.key === selectedMode
      };
    })
    .filter((s) => s.points.length > 0);

  const yTicks = Array.from({ length: 5 }, (_, i) => yMax - (yRange * i) / 4);

  const xLabels: Array<{ x: number; label: string }> = [];
  const indices = [...new Set([0, Math.floor((history.length - 1) / 2), history.length - 1])];
  for (const i of indices) {
    xLabels.push({ x: xOf(history[i].timestamp), label: fmtTime(history[i].timestamp) });
  }

  return { series, yTicks, xLabels };
}

/* ------------------------------------------------------------------ */
/*  Sparkline (tax & cost)                                             */
/* ------------------------------------------------------------------ */

function sparkPts(values: number[]) {
  if (values.length <= 1) return values.length === 1 ? "0,24 100,24" : "";
  const mn = Math.min(...values);
  const rng = Math.max(...values) - mn || 1;
  return values.map((v, i) => `${(i / (values.length - 1)) * 100},${48 - ((v - mn) / rng) * 44}`).join(" ");
}

function Sparkline({ values, tone }: { values: number[]; tone: "tax" | "cost" }) {
  return (
    <div className={`sparkline ${tone}`}>
      <svg aria-hidden="true" viewBox="0 0 100 48" preserveAspectRatio="none">
        <polyline points={sparkPts(values)} />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Brent price chart                                                  */
/* ------------------------------------------------------------------ */

function BrentPriceChart({
  serverHistory,
  selectedMode,
  chartPeriod,
  onPeriodChange
}: {
  serverHistory: ServerHistoryPoint[];
  selectedMode: BrentSourceMode;
  chartPeriod: ChartPeriod;
  onPeriodChange: (p: ChartPeriod) => void;
}) {
  const { series, yTicks, xLabels } = buildMultiSeriesChart(serverHistory, selectedMode);
  const ordered = [...series].sort((a, b) => Number(a.active) - Number(b.active));

  return (
    <div className="brent-chart-shell">
      <div className="chart-toolbar">
        <div className="period-picks">
          {periodOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={opt.value === chartPeriod ? "period-chip active" : "period-chip"}
              onClick={() => onPeriodChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.key} className={`legend-item ${s.active ? "legend-active" : ""}`}>
              <span className="legend-swatch" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <div className="brent-chart-frame">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="Graphique comparatif du prix Brent"
        >
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.32" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
              </linearGradient>
            ))}
          </defs>

          {yTicks.map((tick) => {
            const allVals: number[] = [];
            for (const h of serverHistory) {
              allVals.push(h.aggregatePriceUsd);
              if (h.p1PriceUsd !== null) allVals.push(h.p1PriceUsd);
              if (h.p2PriceUsd !== null) allVals.push(h.p2PriceUsd);
            }
            const yMin = Math.min(...allVals);
            const yMax = Math.max(...allVals);
            const yRange = yMax - yMin || 1;
            const yPad = yRange * 0.08;
            const effMin = yMin - yPad;
            const effRange = yRange + yPad * 2;
            const iH = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;
            const y = CHART_PAD.top + iH - ((tick - effMin) / effRange) * iH;

            return (
              <g key={tick}>
                <line className="chart-gridline" x1={CHART_PAD.left} x2={CHART_WIDTH - CHART_PAD.right} y1={y} y2={y} />
                <text className="chart-axis-label" x={CHART_WIDTH - CHART_PAD.right + 10} y={y + 4}>
                  {fmt$(tick, "USD")}
                </text>
              </g>
            );
          })}

          {ordered.map((s) => {
            if (s.points.length === 0) return null;
            const d = s.points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
            const last = s.points[s.points.length - 1];
            const first = s.points[0];
            const bottomY = CHART_HEIGHT - CHART_PAD.bottom;

            return (
              <g key={s.key}>
                {s.active ? (
                  <path d={`${d} L ${last.x.toFixed(2)},${bottomY} L ${first.x.toFixed(2)},${bottomY} Z`} fill={`url(#area-${s.key})`} />
                ) : null}
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.active ? 4 : 2.2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={s.active ? "none" : "8 6"}
                />
                <circle
                  cx={last.x}
                  cy={last.y}
                  r={s.active ? 5.5 : 3.5}
                  fill="#fff6ec"
                  stroke={s.color}
                  strokeWidth={s.active ? 3 : 2}
                />
              </g>
            );
          })}

          {xLabels.map((lbl, i) => (
            <text
              key={`${lbl.label}-${i}`}
              className="chart-time-label"
              x={lbl.x}
              y={CHART_HEIGHT - 8}
              textAnchor={i === 0 ? "start" : i === xLabels.length - 1 ? "end" : "middle"}
            >
              {lbl.label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tax card                                                           */
/* ------------------------------------------------------------------ */

function TaxCard({ tax }: { tax: TaxModel }) {
  return (
    <article className="tax-card">
      <div>
        <p className="eyebrow">{tax.country}</p>
        <h3>{fmtPct(tax.estimatedTaxRate)}</h3>
      </div>
      <div className="tax-split">
        <span>SP95 {fmtPct(tax.petrol95TaxRate)}</span>
        <span>Diesel {fmtPct(tax.dieselTaxRate)}</span>
      </div>
      <div className={`tax-meter ${taxTone(tax.estimatedTaxRate)}`}>
        <span style={{ width: `${Math.max(8, tax.estimatedTaxRate * 100)}%` }} />
      </div>
    </article>
  );
}

/* ================================================================== */
/*  Main component                                                     */
/* ================================================================== */

export function DashboardClient() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [clientHistory, setClientHistory] = useState<ClientHistoryPoint[]>([]);
  const [serverHistory, setServerHistory] = useState<ServerHistoryPoint[]>([]);
  const [sourceMode, setSourceMode] = useState<BrentSourceMode>("aggregate");
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>("1h");
  const [refreshSeconds, setRefreshSeconds] = useState(60);
  const [isAutoRefreshEnabled, setIsAutoRefreshEnabled] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchServerHistory = useCallback(async () => {
    try {
      const res = await fetch(`/api/history?period=${chartPeriod}`, { cache: "no-store" });
      if (res.ok) {
        setServerHistory((await res.json()) as ServerHistoryPoint[]);
      }
    } catch {
      /* non-blocking */
    }
  }, [chartPeriod]);

  const applySnapshot = useCallback((data: DashboardSnapshot) => {
    const avg =
      data.taxModels.length === 0
        ? 0
        : data.taxModels.reduce((s, t) => s + t.estimatedTaxRate, 0) / data.taxModels.length;

    setSnapshot(data);
    setError(null);
    setClientHistory((prev) => {
      if (prev.some((e) => e.updatedAt === data.updatedAt && e.sourceMode === data.brent.selectedMode)) {
        return prev;
      }
      return [
        ...prev,
        {
          updatedAt: data.updatedAt,
          brentPriceUsd: data.brent.aggregated.priceUsd,
          averageTaxRate: avg,
          estimatedOilCostPerLiterEur: data.estimatedOilCostPerLiterEur,
          sourceMode: data.brent.selectedMode
        }
      ].slice(-CLIENT_HISTORY_LIMIT);
    });
  }, []);

  useEffect(() => {
    let ignore = false;
    setClientHistory([]);

    const load = async (bg: boolean) => {
      if (!bg) setIsLoading(true);
      else setIsRefreshing(true);

      try {
        const res = await fetch(`/api/dashboard?sourceMode=${sourceMode}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as DashboardSnapshot;
        if (!ignore) {
          applySnapshot(data);
          void fetchServerHistory();
        }
      } catch (err) {
        if (!ignore) setError(err instanceof Error ? err.message : "Erreur inconnue");
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    };

    void load(false);

    if (!isAutoRefreshEnabled) {
      return () => { ignore = true; };
    }

    const id = window.setInterval(() => { void load(true); }, refreshSeconds * 1000);
    return () => { ignore = true; window.clearInterval(id); };
  }, [isAutoRefreshEnabled, refreshSeconds, sourceMode, applySnapshot, fetchServerHistory]);

  useEffect(() => {
    void fetchServerHistory();
  }, [fetchServerHistory]);

  const topTaxCountries = useMemo(() => snapshot?.taxModels.slice(0, 4) ?? [], [snapshot]);

  const taxAverage = useMemo(() => {
    if (!snapshot || snapshot.taxModels.length === 0) return 0;
    return snapshot.taxModels.reduce((s, t) => s + t.estimatedTaxRate, 0) / snapshot.taxModels.length;
  }, [snapshot]);

  const clientSeries = useMemo(() => ({
    tax: clientHistory.map((e) => e.averageTaxRate),
    cost: clientHistory.map((e) => e.estimatedOilCostPerLiterEur)
  }), [clientHistory]);

  const delta = useMemo(() => {
    if (clientHistory.length < 2) return null;
    const prev = clientHistory[clientHistory.length - 2];
    const cur = clientHistory[clientHistory.length - 1];
    return {
      brent: cur.brentPriceUsd - prev.brentPriceUsd,
      tax: cur.averageTaxRate - prev.averageTaxRate,
      cost: cur.estimatedOilCostPerLiterEur - prev.estimatedOilCostPerLiterEur
    };
  }, [clientHistory]);

  const historyWindowLabel = useMemo(() => {
    if (serverHistory.length === 0) return "Aucun point sur cette periode";
    const f = serverHistory[0];
    const l = serverHistory[serverHistory.length - 1];
    return `${serverHistory.length} point(s) de ${fmtTime(f.timestamp)} a ${fmtTime(l.timestamp)}`;
  }, [serverHistory]);

  /* ================================================================ */
  /*  Render                                                           */
  /* ================================================================ */

  return (
    <main className="shell">
      <section className="hero-panel">
        <div className="hero-copy">
          <p className="eyebrow">Brent Oil Scan</p>
          <h1>Dashboard Brent, carburants UE et estimation des taxes</h1>
          <p className="hero-text">
            Selectionne P1, P2 ou l'agregation des deux sources pour piloter tout le dashboard.
            Le graphique principal compare les trois series en temps reel et persiste l'historique cote serveur.
          </p>
        </div>

        <div className="control-panel">
          <div className="control-header">
            <span>Rafraichissement</span>
            <strong>{refreshSeconds}s</strong>
          </div>

          <div className="source-selector-block">
            <label className="selector-label" htmlFor="source-mode">Source Brent</label>
            <select
              id="source-mode"
              className="source-select"
              value={sourceMode}
              onChange={(e) => setSourceMode(e.target.value as BrentSourceMode)}
            >
              {sourceOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <div className="quick-picks">
              {sourceOptions.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={o.value === sourceMode ? "chip active" : "chip"}
                  onClick={() => setSourceMode(o.value)}
                >
                  {o.value.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <input
            aria-label="Intervalle de rafraichissement"
            className="range-input"
            type="range"
            min={15}
            max={300}
            step={15}
            value={refreshSeconds}
            onChange={(e) => setRefreshSeconds(Number(e.target.value))}
          />

          <div className="quick-picks">
            {refreshOptions.map((o) => (
              <button
                key={o}
                type="button"
                className={o === refreshSeconds ? "chip active" : "chip"}
                onClick={() => setRefreshSeconds(o)}
              >
                {o}s
              </button>
            ))}
          </div>

          <div className="control-actions">
            <button
              type="button"
              className={isAutoRefreshEnabled ? "toggle active" : "toggle"}
              onClick={() => setIsAutoRefreshEnabled((v) => !v)}
            >
              {isAutoRefreshEnabled ? "Auto-refresh actif" : "Auto-refresh coupe"}
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={async () => {
                setIsRefreshing(true);
                try {
                  const res = await fetch(`/api/dashboard?sourceMode=${sourceMode}`, { cache: "no-store" });
                  if (!res.ok) throw new Error(`HTTP ${res.status}`);
                  applySnapshot((await res.json()) as DashboardSnapshot);
                  void fetchServerHistory();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur inconnue");
                } finally {
                  setIsRefreshing(false);
                }
              }}
            >
              Rafraichir maintenant
            </button>
          </div>

          <p className="microcopy">
            Mode actif {snapshot?.brent.selectedLabel ?? sourceOptions.find((o) => o.value === sourceMode)?.label}
          </p>
          <p className="microcopy">
            Derniere synchro {snapshot ? fmtDate(snapshot.updatedAt) : "en attente"}
            {isRefreshing ? " | mise a jour en cours" : ""}
          </p>
        </div>
      </section>

      {error ? <div className="error-banner">Impossible de charger les donnees: {error}</div> : null}

      <section className="stats-grid">
        <article className="stat-card spotlight">
          <p className="eyebrow">Brent selectionne</p>
          <h2>{snapshot ? fmt$(snapshot.brent.aggregated.priceUsd, "USD") : "--"}</h2>
          <p>
            {snapshot
              ? `${snapshot.brent.selectedLabel} avec ${snapshot.brent.liveSourceCount} source(s) live.`
              : "Chargement des flux Brent..."}
          </p>
        </article>

        <article className="stat-card">
          <p className="eyebrow">Cout estime litre</p>
          <h2>{snapshot ? fmt$(snapshot.estimatedOilCostPerLiterEur, "EUR") : "--"}</h2>
          <p>Brut converti en EUR, raffinage estime et distribution inclus.</p>
        </article>

        <article className="stat-card">
          <p className="eyebrow">Taux fiscal moyen</p>
          <h2>{snapshot ? fmtPct(taxAverage) : "--"}</h2>
          <p>Indicateur moyen calcule sur l'echantillon de pays du dashboard.</p>
        </article>

        <article className="stat-card">
          <p className="eyebrow">Spread des sources</p>
          <h2>
            {snapshot && snapshot.brent.spreadUsd !== null
              ? fmt$(snapshot.brent.spreadUsd, "USD")
              : "N/A"}
          </h2>
          <p>Utile surtout en mode agregation pour visualiser l'ecart P1 vs P2.</p>
        </article>
      </section>

      <section className="trend-grid">
        <article className="panel brent-chart-panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Brent chart</p>
              <h2>Prix comparatif P1 / P2 / Agrege</h2>
            </div>
            <span className="panel-badge">{serverHistory.length} points</span>
          </div>

          <div className="chart-hero-row">
            <div className="chart-value-stack">
              <strong>{snapshot ? fmt$(snapshot.brent.aggregated.priceUsd, "USD") : "--"}</strong>
              <span>
                {delta
                  ? `${fmtSigned$(delta.brent, "USD")} depuis le refresh precedent`
                  : "Variation disponible apres 2 refreshs"}
              </span>
            </div>
            <div className="chart-value-stack subtle">
              <strong>{snapshot?.brent.selectedLabel ?? "Mode en attente"}</strong>
              <span>{historyWindowLabel}</span>
            </div>
          </div>

          <BrentPriceChart
            serverHistory={serverHistory}
            selectedMode={sourceMode}
            chartPeriod={chartPeriod}
            onPeriodChange={setChartPeriod}
          />
        </article>

        <article className="panel trend-panel secondary-trend">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Fiscalite moyenne</p>
              <h2>Evolution estimee</h2>
            </div>
            <span className="panel-badge">Temps reel UI</span>
          </div>

          <div className="trend-stack">
            <div className="trend-body compact">
              <div className="trend-summary">
                <strong>{snapshot ? fmtPct(taxAverage) : "--"}</strong>
                <span>
                  {delta
                    ? `${fmtSignedPct(delta.tax)} vs dernier refresh`
                    : "Variation disponible apres 2 refreshs"}
                </span>
              </div>
              <Sparkline tone="tax" values={clientSeries.tax} />
            </div>

            <div className="trend-body compact">
              <div className="trend-summary">
                <strong>{snapshot ? fmt$(snapshot.estimatedOilCostPerLiterEur, "EUR") : "--"}</strong>
                <span>
                  {delta
                    ? `${fmtSigned$(delta.cost, "EUR")} sur le cout estime`
                    : "Variation disponible apres 2 refreshs"}
                </span>
              </div>
              <Sparkline tone="cost" values={clientSeries.cost} />
            </div>
          </div>

          <p className="trend-caption">{historyWindowLabel}</p>
        </article>
      </section>

      <section className="content-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Sources Brent</p>
              <h2>Etat des connecteurs</h2>
            </div>
            <span className="panel-badge">API aggregation</span>
          </div>

          <div className="source-list">
            {snapshot?.brent.sources.map((src) => (
              <article className="source-card" key={src.name}>
                <div className="source-row">
                  <strong>{src.name}</strong>
                  <span className={`status-pill ${src.status}`}>{src.status}</span>
                </div>
                <p>{src.message}</p>
                <div className="source-metrics">
                  <span>{src.priceUsd !== null ? fmt$(src.priceUsd, "USD") : "N/A"}</span>
                  <span>{src.timestamp ? fmtDate(src.timestamp) : "Sans horodatage"}</span>
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="panel accent-panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Top fiscalite estimee</p>
              <h2>Lecture rapide</h2>
            </div>
            <span className="panel-badge">Tax model</span>
          </div>

          <div className="tax-card-grid">
            {topTaxCountries.map((t) => (
              <TaxCard key={t.country} tax={t} />
            ))}
          </div>
        </div>
      </section>

      <section className="panel table-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Prix pompe UE</p>
            <h2>Comparatif par pays</h2>
          </div>
          <span className="panel-badge">Dataset embarque</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pays</th>
                <th>SP95</th>
                <th>Diesel</th>
                <th>Taxe estimee</th>
                <th>Visualisation</th>
              </tr>
            </thead>
            <tbody>
              {snapshot?.taxModels.map((tax) => {
                const fuel = snapshot.fuelPrices.find((f) => f.country === tax.country);
                return (
                  <tr key={tax.country}>
                    <td>{tax.country}</td>
                    <td>{fuel ? fmt$(fuel.petrol95, "EUR") : "N/A"}</td>
                    <td>{fuel ? fmt$(fuel.diesel, "EUR") : "N/A"}</td>
                    <td>{fmtPct(tax.estimatedTaxRate)}</td>
                    <td>
                      <div className={`table-meter ${taxTone(tax.estimatedTaxRate)}`}>
                        <span style={{ width: `${Math.max(8, tax.estimatedTaxRate * 100)}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="formula-strip">
        <div>
          <p className="eyebrow">Modele de calcul</p>
          <h2>{snapshot?.calculation.formulaLabel ?? "Taxes ~= Prix pompe - cout petrole raffine - distribution"}</h2>
        </div>
        <p>
          {snapshot?.calculation.summary ??
            "Le dashboard applique une estimation pragmatique a partir du Brent, d'un raffinage moyen et d'un cout de distribution fixe."}
        </p>
      </section>

      <section className="footer-grid">
        <article className="footer-card">
          <p className="eyebrow">Hypotheses</p>
          <p>
            Raffinage {snapshot ? fmt$(snapshot.calculation.refiningCostPerLiterEur, "EUR") : "--"} par litre,
            distribution {snapshot ? fmt$(snapshot.calculation.distributionCostPerLiterEur, "EUR") : "--"}.
          </p>
        </article>

        <article className="footer-card">
          <p className="eyebrow">Conversion</p>
          <p>
            1 baril = {snapshot?.calculation.barrelToLiters ?? 158.987} litres, taux USD/EUR{" "}
            {snapshot?.calculation.usdToEur ?? 0.92}.
          </p>
        </article>

        <article className="footer-card">
          <p className="eyebrow">Etat</p>
          <p>
            {isLoading
              ? "Initialisation du dashboard..."
              : "Dashboard actif et reconfigurable sans rechargement."}
          </p>
        </article>
      </section>
    </main>
  );
}
