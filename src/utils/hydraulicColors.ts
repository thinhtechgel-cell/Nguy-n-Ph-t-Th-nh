import {
  LinkDisplayMetric,
  NodeDisplayMetric,
  TcvnThresholds,
} from '../types/hydraulic';

export interface LegendBand {
  color: string;
  label: string;
}

export function getNodeMetricColor(
  value: number,
  metric: NodeDisplayMetric,
  tcvn: TcvnThresholds
): string {
  if (metric === 'pressure') {
    if (value < 10) return '#EF4444'; // Crimson: < 10 m
    if (value < tcvn.minPressure || value < 20) return '#F59E0B'; // Amber: 10 - 20 m
    if (value <= tcvn.maxPressure) return '#10B981'; // Emerald: 20 - 45 m
    return '#38BDF8'; // Sky Blue: >= 45 m (over-pressurized)
  }
  if (metric === 'head') {
    if (value < 20) return '#EF4444';
    if (value < 35) return '#F59E0B';
    if (value <= 55) return '#10B981';
    return '#38BDF8';
  }
  // demand (L/s)
  if (value <= 0.1) return '#64748B';
  if (value < 10) return '#38BDF8';
  if (value < 25) return '#10B981';
  return '#F59E0B';
}

export function getLinkMetricColor(
  value: number,
  metric: LinkDisplayMetric,
  tcvn: TcvnThresholds,
  isOffOrClosed?: boolean
): string {
  if (isOffOrClosed) return '#475569';
  if (metric === 'velocity') {
    if (value < 0.5) return '#38BDF8'; // Sky Blue: < 0.5 m/s
    if (value <= tcvn.economicVelocityMax) return '#10B981'; // Emerald: 0.5 - 1.5 m/s
    if (value <= tcvn.maxVelocity) return '#F59E0B'; // Amber: 1.5 - 2.2 m/s
    return '#EF4444'; // Crimson: >= 2.2 m/s
  }
  if (metric === 'flow') {
    const abs = Math.abs(value);
    if (abs < 5) return '#38BDF8';
    if (abs < 35) return '#10B981';
    if (abs < 70) return '#F59E0B';
    return '#EF4444';
  }
  // unitHeadloss (m/km)
  if (value < 1.5) return '#38BDF8';
  if (value < 5.0) return '#10B981';
  if (value < 10.0) return '#F59E0B';
  return '#EF4444';
}

export function getNodeLegendBands(
  metric: NodeDisplayMetric,
  tcvn: TcvnThresholds
): LegendBand[] {
  if (metric === 'pressure') {
    return [
      { color: '#EF4444', label: '< 10 m (Thiếu áp)' },
      { color: '#F59E0B', label: `10 – 20 m (Ngưỡng ${tcvn.minPressure} m)` },
      { color: '#10B981', label: `20 – ${tcvn.maxPressure} m (Đạt chuẩn)` },
      { color: '#38BDF8', label: `≥ ${tcvn.maxPressure} m (Áp cao)` },
    ];
  }
  if (metric === 'head') {
    return [
      { color: '#EF4444', label: '< 20 m' },
      { color: '#F59E0B', label: '20 – 35 m' },
      { color: '#10B981', label: '35 – 55 m' },
      { color: '#38BDF8', label: '≥ 55 m' },
    ];
  }
  return [
    { color: '#64748B', label: '0 L/s (Không tải)' },
    { color: '#38BDF8', label: '< 10 L/s' },
    { color: '#10B981', label: '10 – 25 L/s' },
    { color: '#F59E0B', label: '≥ 25 L/s' },
  ];
}

export function getLinkLegendBands(
  metric: LinkDisplayMetric,
  tcvn: TcvnThresholds
): LegendBand[] {
  if (metric === 'velocity') {
    return [
      { color: '#38BDF8', label: '< 0.5 m/s (Chậm)' },
      { color: '#10B981', label: `0.5 – ${tcvn.economicVelocityMax} m/s (Kinh tế)` },
      { color: '#F59E0B', label: `${tcvn.economicVelocityMax} – ${tcvn.maxVelocity} m/s` },
      { color: '#EF4444', label: `≥ ${tcvn.maxVelocity} m/s (Quá nhanh)` },
    ];
  }
  if (metric === 'flow') {
    return [
      { color: '#38BDF8', label: '< 5 L/s' },
      { color: '#10B981', label: '5 – 35 L/s' },
      { color: '#F59E0B', label: '35 – 70 L/s' },
      { color: '#EF4444', label: '≥ 70 L/s' },
    ];
  }
  return [
    { color: '#38BDF8', label: '< 1.5 m/km' },
    { color: '#10B981', label: '1.5 – 5.0 m/km' },
    { color: '#F59E0B', label: '5.0 – 10.0 m/km' },
    { color: '#EF4444', label: '≥ 10.0 m/km' },
  ];
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount)) + ' đ';
}
