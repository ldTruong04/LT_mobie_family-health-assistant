import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  LayoutChangeEvent,
  ScrollView,
} from 'react-native';
import Svg, {
  Path,
  Line,
  Rect,
  Circle,
  Text as SvgText,
  Defs,
  LinearGradient,
  Stop,
  G,
} from 'react-native-svg';
import { colors, typography, spacing, borderRadius } from '../../theme';

import { AppIcon } from './AppIcon';
export type TimeRange = '7d' | '1m' | '1y' | '3y' | 'all';

export interface ChartDataPoint {
  label: string;
  value: number | null;
  secondaryValue?: number;
  dateStr?: string;
  measuredAt?: string;
  warningLevel?: 'normal' | 'warning' | 'danger' | string;
}

export type DataPoint = ChartDataPoint;

export interface TargetRange {
  min: number;
  max: number;
  secondaryMin?: number;
  secondaryMax?: number;
  label?: string;
}

interface TrendChartProps {
  title: string;
  unit: string;
  data: ChartDataPoint[];
  primaryColor?: string;
  secondaryColor?: string;
  type?: 'line' | 'bar';
  targetRange?: TargetRange;
  onRangeChange?: (range: TimeRange) => void;
  headerRight?: React.ReactNode;
}

export const TrendChart: React.FC<TrendChartProps> = ({
  title,
  unit,
  data,
  primaryColor = '#0D9488', // Teal modern
  secondaryColor = '#6366F1', // Indigo modern
  type = 'line',
  targetRange,
  onRangeChange,
  headerRight,
}) => {
  const [selectedRange, setSelectedRange] = useState<TimeRange>('7d');
  const [chartMode, setChartMode] = useState<'line' | 'bar'>(type);
  const [chartWidth, setChartWidth] = useState<number>(330);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const scrollRef = useRef<any>(null);

  const chartHeight = 210;
  const paddingLeft = 36;
  const paddingRight = 12;
  const innerPad = 12;
  const paddingTop = 26;
  const paddingBottom = 38;
  const ZOOM_LEVELS = [1, 2, 4, 8, 16];

  const handleLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    if (width > 0 && Math.abs(width - chartWidth) > 5) {
      setChartWidth(width);
    }
  };

  const handleRangeSelect = (range: TimeRange) => {
    setSelectedRange(range);
    setSelectedIndex(null);
    setZoom(1);
    if (onRangeChange) onRangeChange(range);
  };

  const changeZoom = (dir: 1 | -1) => {
    const idx = ZOOM_LEVELS.indexOf(zoom);
    const next = ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, idx + dir))];
    if (next !== zoom) setZoom(next);
  };

  // Derive default target ranges if not provided based on unit/title
  const resolvedTargetRange: TargetRange | undefined = targetRange || (() => {
    const t = title.toLowerCase();
    const u = unit.toLowerCase();
    if (t.includes('huyết áp') || u.includes('mmhg')) {
      return { min: 90, max: 120, secondaryMin: 60, secondaryMax: 80, label: 'Chuẩn WHO: 90-120/60-80' };
    }
    if (t.includes('nhịp tim') || u.includes('bpm')) {
      return { min: 60, max: 100, label: 'Chuẩn: 60-100 BPM' };
    }
    if (t.includes('spo2') || u.includes('%')) {
      return { min: 95, max: 100, label: 'Chuẩn: 95-100%' };
    }
    if (t.includes('đường huyết') || u.includes('mg/dl')) {
      return { min: 70, max: 130, label: 'Chuẩn đói: 70-130' };
    }
    if (t.includes('nhiệt độ') || u.includes('°c')) {
      return { min: 36.5, max: 37.5, label: 'Chuẩn: 36.5-37.5°C' };
    }
    return undefined;
  })();

  // Chỉ giữ các lần đo có giá trị, sắp theo thời gian
  const isNum = (v: unknown): v is number => typeof v === 'number' && !isNaN(v);
  const points = data
    .map((d) => ({ ...d, ts: d.measuredAt ? new Date(d.measuredAt).getTime() : NaN }))
    .filter((d) => isNum(d.value) && Number.isFinite(d.ts))
    .sort((a, b) => a.ts - b.ts);

  // Statistical calculations
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const values = points.map((d) => d.value as number);
  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const avgValue = values.length > 0 ? round1(values.reduce((a, b) => a + b, 0) / values.length) : 0;
  const minValue = values.length > 0 ? Math.min(...values) : 0;
  const maxValue = values.length > 0 ? Math.max(...values) : 0;

  // Percentage in safe target range
  const inTargetCount = resolvedTargetRange
    ? points.filter((d) => {
        const v = d.value as number;
        const okMain = v >= resolvedTargetRange.min && v <= resolvedTargetRange.max;
        if (d.secondaryValue === undefined || resolvedTargetRange.secondaryMin === undefined) return okMain;
        return okMain && d.secondaryValue >= resolvedTargetRange.secondaryMin && d.secondaryValue <= (resolvedTargetRange.secondaryMax ?? Infinity);
      }).length
    : 0;
  const targetPct = values.length > 0 ? Math.round((inTargetCount / values.length) * 100) : 0;

  // ---------- Trục Oy ----------
  const allYValues: number[] = [];
  points.forEach((d) => {
    allYValues.push(d.value as number);
    if (isNum(d.secondaryValue)) allYValues.push(d.secondaryValue);
  });
  if (resolvedTargetRange) {
    allYValues.push(resolvedTargetRange.min, resolvedTargetRange.max);
    if (resolvedTargetRange.secondaryMin !== undefined) allYValues.push(resolvedTargetRange.secondaryMin);
    if (resolvedTargetRange.secondaryMax !== undefined) allYValues.push(resolvedTargetRange.secondaryMax);
  }
  const rawMinY = allYValues.length > 0 ? Math.min(...allYValues) : 0;
  const rawMaxY = allYValues.length > 0 ? Math.max(...allYValues) : 100;
  const rawSpan = Math.max(rawMaxY - rawMinY, 1);
  const niceStep = (() => {
    const rough = rawSpan / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const n = rough / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  })();
  const minY = Math.max(0, Math.floor(rawMinY / niceStep) * niceStep - (rawMinY % niceStep === 0 ? niceStep : 0));
  const maxY = Math.ceil(rawMaxY / niceStep) * niceStep + (rawMaxY % niceStep === 0 ? niceStep : 0);
  const ySpan = Math.max(maxY - minY, 1);
  const yTicks: number[] = [];
  for (let v = minY; v <= maxY + niceStep / 2; v += niceStep) yTicks.push(round1(v));

  const plotHeight = chartHeight - paddingTop - paddingBottom;
  const baselineBottom = paddingTop + plotHeight;
  const getYCoord = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val));
    return paddingTop + plotHeight - ((clamped - minY) / ySpan) * plotHeight;
  };

  // ---------- Trục Ox theo thời gian ----------
  const DAY = 24 * 60 * 60 * 1000;
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const domainEnd = startOfToday + DAY;
  const rangeDays: Record<TimeRange, number> = { '7d': 7, '1m': 30, '1y': 365, '3y': 1095, all: 0 };
  let domainStart = startOfToday - (rangeDays[selectedRange] - 1) * DAY;
  if (selectedRange === 'all') {
    const first = points.length > 0 ? points[0].ts : domainEnd - 30 * DAY;
    const firstDay = new Date(first);
    domainStart = Math.min(new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate()).getTime(), domainEnd - 7 * DAY);
  }
  const domainSpan = Math.max(domainEnd - domainStart, DAY);
  const spanDays = domainSpan / DAY;

  const viewportWidth = Math.max(chartWidth - paddingLeft, 60);
  const contentWidth = viewportWidth * zoom;
  const plotWidth = Math.max(contentWidth - innerPad * 2 - paddingRight, 40);
  const pxPerDay = plotWidth / spanDays;
  const getX = (ts: number) => innerPad + ((Math.max(domainStart, Math.min(domainEnd, ts)) - domainStart) / domainSpan) * plotWidth;

  // Mốc trên trục Ox: theo ngày khi đủ chỗ, theo tháng khi xem dài, theo năm khi rất dài
  const MIN_GAP = 46;
  type Tick = { ts: number; label: string; sub?: string };
  const xTicks: Tick[] = [];
  const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const dayStep = [1, 2, 3, 5, 7, 14].find((k) => k * pxPerDay >= MIN_GAP);
  const monthStep = [1, 2, 3, 6].find((k) => k * 30.4 * pxPerDay >= MIN_GAP);
  if (dayStep) {
    for (let t = domainStart; t < domainEnd; t += dayStep * DAY) {
      const d = new Date(t);
      xTicks.push({ ts: t + DAY / 2, label: `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}` });
    }
  } else if (monthStep) {
    const s = new Date(domainStart);
    let m = new Date(s.getFullYear(), s.getMonth() + (s.getDate() > 1 ? 1 : 0), 1);
    let lastYear = -1;
    while (m.getTime() < domainEnd) {
      if (m.getMonth() % monthStep === 0) {
        const showYear = m.getFullYear() !== lastYear;
        xTicks.push({ ts: m.getTime(), label: `T${m.getMonth() + 1}`, sub: showYear ? `${m.getFullYear()}` : undefined });
        lastYear = m.getFullYear();
      }
      m = new Date(m.getFullYear(), m.getMonth() + 1, 1);
    }
  } else {
    const s = new Date(domainStart);
    for (let y = s.getFullYear() + 1; new Date(y, 0, 1).getTime() < domainEnd; y++) {
      xTicks.push({ ts: new Date(y, 0, 1).getTime(), label: `${y}` });
    }
  }

  const coords = points.map((d) => ({
    x: getX(d.ts),
    y: getYCoord(d.value as number),
    y2: isNum(d.secondaryValue) ? getYCoord(d.secondaryValue) : null,
  }));

  const buildPath = (pts: { x: number; y: number }[]) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const primaryLinePath = buildPath(coords);
  const secondaryLinePath = buildPath(
    coords.filter((c) => c.y2 !== null).map((c) => ({ x: c.x, y: c.y2 as number }))
  );
  const primaryAreaPath =
    coords.length > 1
      ? `${primaryLinePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineBottom} L ${coords[0].x.toFixed(1)} ${baselineBottom} Z`
      : '';

  // Đường trung bình động 3 lần đo cho biểu đồ cột
  const movingAverageLineD = buildPath(
    points.map((_, i) => {
      const win = values.slice(Math.max(0, i - 2), i + 1);
      return { x: coords[i].x, y: getYCoord(win.reduce((a, b) => a + b, 0) / win.length) };
    })
  );

  const minGapPx = coords.reduce(
    (g, c, i) => (i === 0 ? g : Math.min(g, c.x - coords[i - 1].x || g)),
    plotWidth
  );
  const barW = Math.max(3, Math.min(14, minGapPx * 0.6, pxPerDay * 0.8 || 14));

  // Khi đổi kỳ hoặc phóng to: cuộn về cuối để thấy lần đo mới nhất
  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 30);
    return () => clearTimeout(t);
  }, [zoom, selectedRange, chartWidth, points.length]);

  // Currently focused point for interactive tooltip
  const activePoint = selectedIndex !== null && points[selectedIndex] ? points[selectedIndex] : null;

  return (
    <View style={styles.container}>
      {/* Header section */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.title}>{title}</Text>
            {resolvedTargetRange?.label && (
              <Text style={styles.targetBadge}><AppIcon name="bullseye-arrow" /> {resolvedTargetRange.label}</Text>
            )}
          </View>
          <View style={styles.headerRightWrap}>{headerRight}</View>
        </View>

        {/* Range Selector & Mode switcher */}
        <View style={styles.controlRow}>
          <View style={styles.rangeSelector}>
            {(['7d', '1m', '1y', '3y', 'all'] as TimeRange[]).map((range) => {
              const isActive = selectedRange === range;
              const labels: Record<TimeRange, string> = {
                '7d': '7N',
                '1m': '1T',
                '1y': '1Năm',
                '3y': '3Năm',
                all: 'Tất cả',
              };
              return (
                <TouchableOpacity
                  key={range}
                  style={[styles.rangePill, isActive && styles.rangePillActive]}
                  onPress={() => handleRangeSelect(range)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.rangeText, isActive && styles.rangeTextActive]}>
                    {labels[range]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Toggle Line / Bar */}
          <View style={styles.modeToggle}>
            <TouchableOpacity
              style={[styles.modeBtn, chartMode === 'line' && styles.modeBtnActive]}
              onPress={() => setChartMode('line')}
            >
              <Text style={[styles.modeText, chartMode === 'line' && styles.modeTextActive]}><AppIcon name="trending-up" /> Đường</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, chartMode === 'bar' && styles.modeBtnActive]}
              onPress={() => setChartMode('bar')}
            >
              <Text style={[styles.modeText, chartMode === 'bar' && styles.modeTextActive]}><AppIcon name="chart-bar" /> Cột</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* KPI Summary Chips */}
      {points.length > 0 && (
        <View style={styles.statsSummary}>
          <View style={styles.statChip}>
            <Text style={styles.statLabel}>Gần nhất</Text>
            <Text style={[styles.statValue, { color: primaryColor }]}>
              {latestPoint?.value ?? '--'}
              {latestPoint?.secondaryValue !== undefined ? `/${latestPoint.secondaryValue}` : ''}{' '}
              <Text style={styles.statUnit}>{unit}</Text>
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statChip}>
            <Text style={styles.statLabel}>Trung bình</Text>
            <Text style={styles.statValue}>
              {avgValue} <Text style={styles.statUnit}>{unit}</Text>
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statChip}>
            <Text style={styles.statLabel}>Biên độ</Text>
            <Text style={styles.statValue}>
              {minValue}-{maxValue}
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statChip}>
            <Text style={styles.statLabel}>Trong chuẩn</Text>
            <Text
              style={[
                styles.statValue,
                { color: targetPct >= 75 ? '#10B981' : targetPct >= 50 ? '#F59E0B' : '#EF4444' },
              ]}
            >
              {targetPct}%
            </Text>
          </View>
        </View>
      )}

      {/* Interactive Tooltip Card */}
      {activePoint && (
        <View style={styles.activeTooltipCard}>
          <View style={styles.tooltipHeader}>
            <Text style={styles.tooltipDate}>
              <AppIcon name="calendar-month-outline" /> {activePoint.dateStr || activePoint.label}
            </Text>
            <TouchableOpacity onPress={() => setSelectedIndex(null)}>
              <AppIcon name="close" style={styles.tooltipClose} standalone />
            </TouchableOpacity>
          </View>
          <View style={styles.tooltipBody}>
            <View style={styles.tooltipValueRow}>
              <View style={[styles.tooltipDot, { backgroundColor: primaryColor }]} />
              <Text style={styles.tooltipLabel}>Chỉ số chính:</Text>
              <Text style={styles.tooltipValueBold}>
                {activePoint.value} {unit}
              </Text>
            </View>
            {activePoint.secondaryValue !== undefined && (
              <View style={styles.tooltipValueRow}>
                <View style={[styles.tooltipDot, { backgroundColor: secondaryColor }]} />
                <Text style={styles.tooltipLabel}>Tâm trương:</Text>
                <Text style={styles.tooltipValueBold}>
                  {activePoint.secondaryValue} mmHg
                </Text>
              </View>
            )}
            <View style={styles.tooltipWarningBadge}>
              <Text style={styles.tooltipWarningText}>
                {activePoint.warningLevel === 'danger'
                  ? <><AppIcon name="alarm-light-outline" color="#DC2626" />{" Nguy cơ báo động y tế"}</>
                  : activePoint.warningLevel === 'warning'
                  ? <><AppIcon name="alert-outline" color="#D97706" />{" Vượt mức khuyến nghị"}</>
                  : <><AppIcon name="check-circle-outline" color="#16A34A" />{" Trong khoảng an toàn"}</>}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* SVG Canvas Area */}
      {points.length === 0 ? (
        <View style={styles.emptyChart}>
          <AppIcon name="trending-down" style={styles.emptyIcon} standalone />
          <Text style={styles.emptyText}>Chưa có số đo trong khoảng thời gian này</Text>
          <Text style={styles.emptySubText}>Chọn khoảng dài hơn hoặc nhập kết quả đo mới để theo dõi</Text>
        </View>
      ) : (
        <View>
          <View style={styles.zoomRow} onLayout={handleLayout}>
            <Text style={styles.zoomHint}>
              {zoom > 1 ? 'Vuốt ngang để xem các mốc khác' : 'Phóng to để xem chi tiết theo ngày'}
            </Text>
            <View style={styles.zoomControls}>
              <TouchableOpacity
                style={[styles.zoomBtn, zoom === ZOOM_LEVELS[0] && styles.zoomBtnDisabled]}
                onPress={() => changeZoom(-1)}
                disabled={zoom === ZOOM_LEVELS[0]}
                accessibilityLabel="Thu nhỏ biểu đồ"
              >
                <AppIcon name="magnify-minus-outline" standalone style={styles.zoomIcon} />
              </TouchableOpacity>
              <Text style={styles.zoomLevel}>x{zoom}</Text>
              <TouchableOpacity
                style={[styles.zoomBtn, zoom === ZOOM_LEVELS[ZOOM_LEVELS.length - 1] && styles.zoomBtnDisabled]}
                onPress={() => changeZoom(1)}
                disabled={zoom === ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
                accessibilityLabel="Phóng to biểu đồ"
              >
                <AppIcon name="magnify-plus-outline" standalone style={styles.zoomIcon} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.chartWrapper}>
            {/* Trục Oy cố định bên trái */}
            <Svg width={paddingLeft} height={chartHeight}>
              {yTicks.map((yVal) => (
                <SvgText
                  key={`ylabel-${yVal}`}
                  x={paddingLeft - 6}
                  y={getYCoord(yVal) + 3}
                  fill="#64748B"
                  fontSize="9"
                  fontWeight="500"
                  textAnchor="end"
                >
                  {yVal}
                </SvgText>
              ))}
            </Svg>

            <ScrollView
              ref={scrollRef}
              horizontal
              scrollEnabled={zoom > 1}
              showsHorizontalScrollIndicator={zoom > 1}
              style={{ width: viewportWidth, flexGrow: 0 }}
            >
              <Svg width={contentWidth} height={chartHeight}>
                <Defs>
                  <LinearGradient id="primaryAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={primaryColor} stopOpacity="0.22" />
                    <Stop offset="100%" stopColor={primaryColor} stopOpacity="0.02" />
                  </LinearGradient>
                </Defs>

                {/* Lưới ngang */}
                {yTicks.map((yVal) => (
                  <Line
                    key={`grid-${yVal}`}
                    x1={0}
                    y1={getYCoord(yVal)}
                    x2={contentWidth}
                    y2={getYCoord(yVal)}
                    stroke="#E2E8F0"
                    strokeWidth="1"
                    strokeDasharray="2,3"
                  />
                ))}

                {/* Vùng chuẩn */}
                {resolvedTargetRange && (
                  <G>
                    <Rect
                      x={0}
                      y={getYCoord(resolvedTargetRange.max)}
                      width={contentWidth}
                      height={Math.max(getYCoord(resolvedTargetRange.min) - getYCoord(resolvedTargetRange.max), 2)}
                      fill="#10B981"
                      fillOpacity="0.10"
                    />
                    {[resolvedTargetRange.max, resolvedTargetRange.min].map((v) => (
                      <Line
                        key={`target-${v}`}
                        x1={0}
                        y1={getYCoord(v)}
                        x2={contentWidth}
                        y2={getYCoord(v)}
                        stroke="#10B981"
                        strokeDasharray="4,4"
                        strokeWidth="1.2"
                        strokeOpacity="0.8"
                      />
                    ))}
                  </G>
                )}

                {/* Lưới dọc và nhãn trục Ox */}
                {xTicks.map((tk) => {
                  const x = getX(tk.ts);
                  return (
                    <G key={`xtick-${tk.ts}`}>
                      <Line x1={x} y1={paddingTop} x2={x} y2={baselineBottom} stroke="#F1F5F9" strokeWidth="1" />
                      <Line x1={x} y1={baselineBottom} x2={x} y2={baselineBottom + 4} stroke="#CBD5E1" strokeWidth="1" />
                      <SvgText x={x} y={baselineBottom + 15} fill="#64748B" fontSize="9.5" fontWeight="500" textAnchor="middle">
                        {tk.label}
                      </SvgText>
                      {tk.sub && (
                        <SvgText x={x} y={baselineBottom + 27} fill="#94A3B8" fontSize="8.5" fontWeight="600" textAnchor="middle">
                          {tk.sub}
                        </SvgText>
                      )}
                    </G>
                  );
                })}
                <Line x1={0} y1={baselineBottom} x2={contentWidth} y2={baselineBottom} stroke="#CBD5E1" strokeWidth="1" />

                {chartMode === 'line' ? (
                  <G>
                    {primaryAreaPath ? <Path d={primaryAreaPath} fill="url(#primaryAreaGrad)" /> : null}
                    {secondaryLinePath ? (
                      <Path d={secondaryLinePath} fill="none" stroke={secondaryColor} strokeWidth="2" strokeDasharray="5,3" />
                    ) : null}
                    {primaryLinePath ? (
                      <Path
                        d={primaryLinePath}
                        fill="none"
                        stroke={primaryColor}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : null}
                  </G>
                ) : (
                  <G>
                    {points.map((d, i) => {
                      const c = coords[i];
                      const isDanger = d.warningLevel === 'danger';
                      const isWarning = d.warningLevel === 'warning';
                      const barFill = isDanger ? '#EF4444' : isWarning ? '#F59E0B' : primaryColor;
                      return (
                        <Rect
                          key={`bar-${i}`}
                          x={c.x - barW / 2}
                          y={c.y}
                          width={barW}
                          height={Math.max(baselineBottom - c.y, 3)}
                          rx={Math.min(3, barW / 2)}
                          fill={barFill}
                          fillOpacity={selectedIndex === i ? 1 : 0.82}
                          stroke={selectedIndex === i ? '#0F172A' : 'none'}
                          strokeWidth="1.2"
                          onPress={() => setSelectedIndex(i)}
                        />
                      );
                    })}
                    {points.length > 2 && (
                      <Path
                        d={movingAverageLineD}
                        fill="none"
                        stroke="#334155"
                        strokeWidth="1"
                        strokeDasharray="6,4"
                        strokeOpacity="0.7"
                      />
                    )}
                  </G>
                )}

                {/* Đường dóng điểm đang chọn */}
                {activePoint && (
                  <Line
                    x1={coords[selectedIndex as number].x}
                    y1={paddingTop}
                    x2={coords[selectedIndex as number].x}
                    y2={baselineBottom}
                    stroke="#0F766E"
                    strokeWidth="1.5"
                    strokeDasharray="3,3"
                  />
                )}

                {/* Điểm đo */}
                {chartMode === 'line' &&
                  points.map((d, i) => {
                    const c = coords[i];
                    const isSelected = selectedIndex === i;
                    const dotColor =
                      d.warningLevel === 'danger' ? '#EF4444' : d.warningLevel === 'warning' ? '#F59E0B' : primaryColor;
                    const r = isSelected ? 5.5 : points.length > 40 && zoom < 4 ? 2.5 : 3.5;
                    return (
                      <G key={`pt-${i}`} onPress={() => setSelectedIndex(i)}>
                        <Circle cx={c.x} cy={c.y} r="12" fill="transparent" onPress={() => setSelectedIndex(i)} />
                        {isSelected && <Circle cx={c.x} cy={c.y} r="9" fill={dotColor} fillOpacity="0.25" />}
                        <Circle cx={c.x} cy={c.y} r={r} fill="#FFFFFF" stroke={dotColor} strokeWidth={isSelected ? 3 : 2} />
                        {c.y2 !== null && (
                          <Circle cx={c.x} cy={c.y2} r={Math.max(r - 1, 2)} fill="#FFFFFF" stroke={secondaryColor} strokeWidth="1.8" />
                        )}
                      </G>
                    );
                  })}
              </Svg>
            </ScrollView>
          </View>
        </View>
      )}

      {/* Legend & Guide footer */}
      <View style={styles.legendContainer}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: primaryColor }]} />
          <Text style={styles.legendText}>Chỉ số chính ({unit})</Text>
        </View>
        {data.some((d) => d.secondaryValue !== undefined) && (
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: secondaryColor }]} />
            <Text style={styles.legendText}>Tâm trương (mmHg)</Text>
          </View>
        )}
        <View style={styles.legendItem}>
          <View style={[styles.legendBox, { backgroundColor: '#10B98133', borderColor: '#10B981' }]} />
          <Text style={styles.legendText}>Vùng chuẩn WHO</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginVertical: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  header: {
    marginBottom: spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  title: {
    ...typography.h3,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  targetBadge: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0D9488',
    marginTop: 2,
  },
  headerRightWrap: {
    alignItems: 'flex-end',
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  rangeSelector: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 2,
  },
  rangePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  rangePillActive: {
    backgroundColor: '#0D9488',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 1,
  },
  rangeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  rangeTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 2,
  },
  modeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  modeBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  modeText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  modeTextActive: {
    fontWeight: '700',
    color: '#0F172A',
  },
  statsSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#EDF2F7',
  },
  statChip: {
    alignItems: 'center',
    flex: 1,
  },
  statDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#E2E8F0',
  },
  statLabel: {
    fontSize: 10,
    color: '#64748B',
    marginBottom: 2,
  },
  statValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  statUnit: {
    fontSize: 9,
    fontWeight: '500',
    color: '#64748B',
  },
  activeTooltipCard: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 10,
    marginVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  tooltipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    paddingBottom: 4,
    marginBottom: 6,
  },
  tooltipDate: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  tooltipClose: {
    fontSize: 12,
    color: '#94A3B8',
    paddingHorizontal: 4,
  },
  tooltipBody: {
    gap: 4,
  },
  tooltipValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tooltipDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6,
  },
  tooltipLabel: {
    fontSize: 12,
    color: '#CBD5E1',
    marginRight: 6,
  },
  tooltipValueBold: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tooltipWarningBadge: {
    marginTop: 4,
    backgroundColor: '#1E293B',
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  tooltipWarningText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#38BDF8',
  },
  chartWrapper: {
    flexDirection: 'row',
    marginTop: 2,
  },
  zoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  zoomHint: {
    flex: 1,
    fontSize: 11,
    color: '#64748B',
  },
  zoomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
    paddingHorizontal: 2,
  },
  zoomBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  zoomBtnDisabled: {
    opacity: 0.35,
  },
  zoomIcon: {
    fontSize: 18,
    color: '#0F766E',
  },
  zoomLevel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
    minWidth: 24,
    textAlign: 'center',
  },
  emptyChart: {
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
  },
  emptySubText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
    textAlign: 'center',
  },
  legendContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 5,
  },
  legendBox: {
    width: 12,
    height: 8,
    borderRadius: 2,
    borderWidth: 1,
    marginRight: 5,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
});
