import React from 'react';
import { View, Text, StyleSheet, ViewStyle, StyleProp, Platform } from 'react-native';
import Svg, {
  Path,
  Circle,
  Line,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
  G,
} from 'react-native-svg';
import { useThemeMode } from '../../context/ThemeContext';
import { colors, typography, spacing, borderRadius } from '../../theme';

export interface BMIGaugeChartProps {
  bmi?: number | string | null;
  height?: number | string | null;
  weight?: number | string | null;
  style?: StyleProp<ViewStyle>;
}

class SafeChartErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(err: any) { console.warn('Lỗi BMIGaugeChart:', err); }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const BMIGaugeChartInner: React.FC<BMIGaugeChartProps> = ({
  bmi,
  height,
  weight,
  style,
}) => {
  const { isDarkMode: rawDarkMode, colors: themeColors } = useThemeMode();
  const isDarkMode = Platform.OS !== 'web' && rawDarkMode;

  // Parse or compute BMI
  let numBmi: number | null = null;
  if (bmi !== undefined && bmi !== null && !isNaN(Number(bmi)) && Number(bmi) > 0) {
    numBmi = Number(Number(bmi).toFixed(1));
  } else if (height && weight) {
    const h = Number(height);
    const w = Number(weight);
    if (h > 40 && h < 250 && w > 10 && w < 300) {
      const hM = h / 100;
      numBmi = +(w / (hM * hM)).toFixed(1);
    }
  }

  // Góc ranh giới vùng Chuẩn an toàn (18.5 - 22.9) được tăng thêm 20%:
  // Từ 91.0° lên 109.2° (chiếm 60.7% toàn bộ biểu đồ, mở rộng đều sang 2 bên)
  const greenStartAngle = 144.6; // Mốc 18.5 (144.6°)
  const greenEndAngle = 35.4;    // Mốc 22.9 (35.4°)

  // Map BMI to pointer angle:
  let pointerAngle = 90; // Mặc định đỉnh giữa 90°
  if (numBmi !== null) {
    if (numBmi < 18.5) {
      // Bên trái: Thiếu cân (BMI 14.0 -> 18.5 tương ứng góc 178° -> 144.6°)
      const minBmi = 14.0;
      const clamped = Math.max(minBmi, numBmi);
      const fraction = (clamped - minBmi) / (18.5 - minBmi);
      pointerAngle = 178 - fraction * (178 - greenStartAngle);
    } else if (numBmi <= 22.9) {
      // Vùng Chuẩn an toàn mở rộng 60.7% (BMI 18.5 -> 22.9 tương ứng góc 144.6° -> 35.4°)
      const fraction = (numBmi - 18.5) / (22.9 - 18.5);
      pointerAngle = greenStartAngle - fraction * (greenStartAngle - greenEndAngle);
    } else {
      // Bên phải: Thừa cân / Béo phì (BMI 22.9 -> 32.0 tương ứng góc 35.4° -> 2°)
      const maxBmi = 32.0;
      const clamped = Math.min(maxBmi, numBmi);
      const fraction = (clamped - 22.9) / (maxBmi - 22.9);
      pointerAngle = greenEndAngle - fraction * (greenEndAngle - 2);
    }
  }

  // Categorize
  let statusText = 'Chưa có dữ liệu';
  let badgeColor = '#94A3B8';
  let badgeBg = isDarkMode ? '#334155' : '#F1F5F9';

  if (numBmi !== null) {
    if (numBmi < 16.5) {
      statusText = 'Gầy nặng (Nguy hiểm)';
      badgeColor = '#EF4444';
      badgeBg = isDarkMode ? '#451A1A' : '#FEE2E2';
    } else if (numBmi < 18.5) {
      statusText = 'Thiếu cân (Gầy)';
      badgeColor = '#F59E0B';
      badgeBg = isDarkMode ? '#451A03' : '#FEF3C7';
    } else if (numBmi <= 22.9) {
      statusText = 'Bình thường (Chuẩn an toàn)';
      badgeColor = '#10B981';
      badgeBg = isDarkMode ? '#064E3B' : '#D1FAE5';
    } else if (numBmi < 25.0) {
      statusText = 'Tiền béo phì (Thừa cân)';
      badgeColor = '#F59E0B';
      badgeBg = isDarkMode ? '#451A03' : '#FEF3C7';
    } else if (numBmi < 30.0) {
      statusText = 'Thừa cân / Béo phì';
      badgeColor = '#F97316';
      badgeBg = isDarkMode ? '#451A03' : '#FFEDD5';
    } else {
      statusText = 'Béo phì (Nguy hiểm)';
      badgeColor = '#EF4444';
      badgeBg = isDarkMode ? '#451A1A' : '#FEE2E2';
    }
  }

  // Geometry constants
  const cx = 100;
  const cy = 96;
  const r = 68;
  const strokeW = 12;

  // Semi-circle path from left (180°) to right (0°)
  const startX = cx - r; // 32
  const startY = cy;     // 96
  const endX = cx + r;   // 168
  const endY = cy;       // 96
  const arcPath = `M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}`;

  // Needle calculation
  const angleRad = (pointerAngle * Math.PI) / 180;
  const needleLength = 52;
  const needleBaseWidth = 4.5;
  const needleTailLength = 10;

  const tipX = cx + needleLength * Math.cos(angleRad);
  const tipY = cy - needleLength * Math.sin(angleRad);

  const rightX = cx + needleBaseWidth * Math.sin(angleRad);
  const rightY = cy + needleBaseWidth * Math.cos(angleRad);

  const leftX = cx - needleBaseWidth * Math.sin(angleRad);
  const leftY = cy - needleBaseWidth * Math.cos(angleRad);

  const tailX = cx - needleTailLength * Math.cos(angleRad);
  const tailY = cy + needleTailLength * Math.sin(angleRad);

  const needlePath = `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${rightX.toFixed(1)} ${rightY.toFixed(1)} L ${tailX.toFixed(1)} ${tailY.toFixed(1)} L ${leftX.toFixed(1)} ${leftY.toFixed(1)} Z`;

  const needleColor = isDarkMode ? '#F8FAFC' : '#1E293B';
  const trackBgColor = isDarkMode ? '#334155' : '#E2E8F0';
  const textColor = isDarkMode ? '#F8FAFC' : themeColors.textPrimary;
  const subTextColor = isDarkMode ? '#94A3B8' : themeColors.textSecondary;
  const markerColor = isDarkMode ? '#FBBF24' : '#D97706';

  // Tọa độ vạch chia ranh giới chuẩn Min 18.5 (122.5°)
  const radMin = (greenStartAngle * Math.PI) / 180;
  const tickMinInnerX = cx + (r - strokeW / 2) * Math.cos(radMin);
  const tickMinInnerY = cy - (r - strokeW / 2) * Math.sin(radMin);
  const tickMinOuterX = cx + (r + strokeW / 2 + 3) * Math.cos(radMin);
  const tickMinOuterY = cy - (r + strokeW / 2 + 3) * Math.sin(radMin);

  // Tọa độ vạch chia ranh giới chuẩn Max 22.9 (57.5°)
  const radMax = (greenEndAngle * Math.PI) / 180;
  const tickMaxInnerX = cx + (r - strokeW / 2) * Math.cos(radMax);
  const tickMaxInnerY = cy - (r - strokeW / 2) * Math.sin(radMax);
  const tickMaxOuterX = cx + (r + strokeW / 2 + 3) * Math.cos(radMax);
  const tickMaxOuterY = cy - (r + strokeW / 2 + 3) * Math.sin(radMax);

  return (
    <View style={[styles.container, style]}>
      {/* Biểu đồ nửa hình tròn với màu chuyển dần mượt mà và vùng xanh chiếm > 1/3 */}
      <View style={styles.chartWrapper}>
        <Svg width={200} height={110} viewBox="0 0 200 110">
          <Defs>
            {/*
              Gradient chuyển màu mượt mà:
              Đỏ -> Cam -> chuyển dần sang Vàng khi chạm ngưỡng 18.5 và 22.9 (được mở rộng thêm 20%) -> Xanh lá an toàn ở trung tâm -> Vàng -> Cam -> Đỏ
            */}
            <LinearGradient id="bmiSmoothGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#EF4444" />
              <Stop offset="4%" stopColor="#F97316" />
              <Stop offset="9.2%" stopColor="#FBBF24" />
              <Stop offset="22%" stopColor="#34D399" />
              <Stop offset="35%" stopColor="#10B981" />
              <Stop offset="65%" stopColor="#10B981" />
              <Stop offset="78%" stopColor="#34D399" />
              <Stop offset="90.8%" stopColor="#FBBF24" />
              <Stop offset="96%" stopColor="#F97316" />
              <Stop offset="100%" stopColor="#EF4444" />
            </LinearGradient>
          </Defs>

          {/* Vòng nền xám mờ phía sau */}
          <Path
            d={arcPath}
            fill="none"
            stroke={trackBgColor}
            strokeWidth={strokeW + 2}
            strokeLinecap="round"
            opacity={0.35}
          />

          {/* Cung màu chuyển tiếp mượt mà liên tục */}
          <Path
            d={arcPath}
            fill="none"
            stroke="url(#bmiSmoothGradient)"
            strokeWidth={strokeW}
            strokeLinecap="round"
          />

          {/* Vạch chia ranh giới chuẩn Min 18.5 */}
          <Line
            x1={tickMinInnerX}
            y1={tickMinInnerY}
            x2={tickMinOuterX}
            y2={tickMinOuterY}
            stroke={markerColor}
            strokeWidth={1.5}
          />

          {/* Vạch chia ranh giới chuẩn Max 22.9 */}
          <Line
            x1={tickMaxInnerX}
            y1={tickMaxInnerY}
            x2={tickMaxOuterX}
            y2={tickMaxOuterY}
            stroke={markerColor}
            strokeWidth={1.5}
          />

          {/* Thông số chỉ hiện số 18.5 và 22.9 được căn chỉnh thẳng theo vạch chia mở rộng */}
          <SvgText
            x={28}
            y={46}
            fill={markerColor}
            fontSize="10"
            fontWeight="bold"
            textAnchor="middle"
          >
            18.5
          </SvgText>

          <SvgText
            x={172}
            y={46}
            fill={markerColor}
            fontSize="10"
            fontWeight="bold"
            textAnchor="middle"
          >
            22.9
          </SvgText>

          {/* Kim chỉ */}
          <G opacity={numBmi !== null ? 1 : 0.45}>
            <Path d={needlePath} fill={needleColor} />
            <Circle
              cx={cx}
              cy={cy}
              r={6.5}
              fill={needleColor}
              stroke={isDarkMode ? '#0F172A' : '#FFFFFF'}
              strokeWidth={1.5}
            />
            <Circle cx={cx} cy={cy} r={2.8} fill={badgeColor} />
          </G>
        </Svg>
      </View>

      {/* Ở dưới là chỉ số BMI và phân loại */}
      <View style={styles.bmiInfoRow}>
        <Text style={[styles.bmiText, { color: textColor }]}>
          BMI:{' '}
          <Text style={[styles.bmiNumber, { color: numBmi ? badgeColor : subTextColor }]}>
            {numBmi !== null ? numBmi : '--'}
          </Text>
          <Text style={[styles.bmiUnit, { color: subTextColor }]}> kg/m²</Text>
        </Text>

        <View style={[styles.badge, { backgroundColor: badgeBg }]}>
          <View style={[styles.badgeDot, { backgroundColor: badgeColor }]} />
          <Text style={[styles.badgeText, { color: badgeColor }]}>{statusText}</Text>
        </View>
      </View>
    </View>
  );
};

export const BMIGaugeChart: React.FC<BMIGaugeChartProps> = (props) => (
  <SafeChartErrorBoundary>
    <BMIGaugeChartInner {...props} />
  </SafeChartErrorBoundary>
);


const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  chartWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bmiInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: -2,
    flexWrap: 'wrap',
  },
  bmiText: {
    fontSize: 14,
    fontWeight: '700',
  },
  bmiNumber: {
    fontSize: 16,
    fontWeight: '800',
  },
  bmiUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
