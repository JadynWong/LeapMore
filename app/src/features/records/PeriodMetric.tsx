import type { EnergyPeriod } from '../../data/energyComposition';
import type { EnergyDay } from '../../data/types';
import { value } from '../../ui/components';
import { Icon, type IconName } from '../../ui/Icon';

export function MetricCard({ icon, label, reading, unit, note }: { icon: IconName; label: string; reading: string; unit?: string; note?: string }) {
  return <div className="card stat energy-metric"><div className="k metric-label"><Icon name={icon} size={14} />{label}</div><strong className="v num">{reading}</strong>
    <div className="energy-unit">{unit}{note && <span>{note}</span>}</div></div>;
}

type Metric = 'km' | 'kwh';
export type Readings = Record<Metric, number | null>;

export function PeriodMetric({ label, icon, period, metric, wide, rows, hours, officialTotal }: {
  label: string; icon: IconName; period: EnergyPeriod; metric: Metric; wide: boolean;
  rows: EnergyDay[]; hours: Readings[]; officialTotal?: number | null;
}) {
  const known = rows.flatMap(row => row[metric] === null ? [] : [row[metric]]);
  const total = officialTotal ?? (known.length ? known.reduce((sum, n) => sum + n, 0) : null);
  const partial = known.length < rows.length && (officialTotal != null ? wide : known.length > 0);
  const note = partial ? (officialTotal != null ? '图表 ' : '小计 ') + known.length + '/' + rows.length + ' 天' : undefined;
  const unit = metric === 'km' ? 'km' : 'kWh';
  if (!wide) return <MetricCard icon={icon} label={label} reading={value(total, 1)} unit={unit} note={note} />;

  const hourly = period === 'day';
  const points = hourly ? hours.map(hour => hour[metric]) : rows.map(row => row[metric]);
  const hasPoints = points.some(n => n !== null);
  const max = Math.max(1, ...points.map(n => n ?? 0));
  const month = new Date(rows[0].day);
  const slots = hourly ? 24 : period === 'week' ? 7 : new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
  const step = 124 / slots;
  const chartLabel = hourly ? '已记录行程 · 按出发小时' : period === 'week' ? '本周逐日' : '本月逐日';
  return <div className={'card period-metric metric-' + metric}><div className="period-reading"><span className="k">{label}</span>
    <strong className="num">{value(total, 1)} <small className="energy-unit">{unit}</small></strong>
    {note && <small className="muted">{note}</small>}</div>
    {hasPoints ? <div className="period-plot">
      <svg viewBox="0 0 124 38" role="img" aria-label={chartLabel + (metric === 'km' ? '里程' : '能耗')}>
        {points.map((n, i) => n === null ? null : <rect key={i} x={i * step + step * .12} y={36 - Math.max(1, n * 34 / max)}
          width={step * .76} height={Math.max(1, n * 34 / max)} rx={Math.min(1.4, step * .12)} fill="currentColor" />)}
      </svg>{hourly && <small>{chartLabel}</small>}</div>
      : hourly && total !== null && <small className="period-no-detail">仅有当日汇总</small>}
  </div>;
}
