import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'hand' | 'people' | 'pin' | 'refresh' | 'area' | 'chevronLeft' | 'lock' | 'check' | 'clock' | 'send' | 'pause' | 'alert';

/** Path ikon disalin dari simbol `#i-*` di design/prototype.html (viewBox 24, stroke 1.9). */
const shapes: Record<IconName, React.ReactNode> = {
  hand: (
    <>
      <Path d="M7 11V6a1.5 1.5 0 0 1 3 0v4" />
      <Path d="M10 10V4.5a1.5 1.5 0 0 1 3 0V10" />
      <Path d="M13 10V5.5a1.5 1.5 0 0 1 3 0V12" />
      <Path d="M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-5-2.7L4 14.5a1.6 1.6 0 0 1 2.6-1.8L7 13" />
    </>
  ),
  people: (
    <>
      <Circle cx={9} cy={8} r={3.5} />
      <Path d="M2.5 20c.8-3.4 3.3-5 6.5-5s5.7 1.6 6.5 5" />
      <Path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <Path d="M18 15.3c1.9.6 3 2.2 3.5 4.7" />
    </>
  ),
  pin: (
    <>
      <Path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <Circle cx={12} cy={9.5} r={2.5} />
    </>
  ),
  refresh: (
    <>
      <Path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5" />
      <Path d="M20 3.5v5h-5" />
    </>
  ),
  chevronLeft: <Path d="M15 4l-8 8 8 8" />,
  lock: (
    <>
      <Rect x={5} y={10} width={14} height={11} rx={2} />
      <Path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  send: <Path d="M4 12 20 4l-6 16-3-7z" />,
  pause: (
    <>
      <Path d="M9 6v12" />
      <Path d="M15 6v12" />
    </>
  ),
  alert: (
    <>
      <Path d="M12 3.5 2.5 20h19z" />
      <Path d="M12 10v4.5" />
      <Path d="M12 17.2v.3" />
    </>
  ),
  area: (
    <>
      <Circle cx={12} cy={12} r={8} strokeDasharray="3 3" />
      <Circle cx={12} cy={12} r={2} />
    </>
  ),
};

export function Icon({ name, color, size = 24 }: { name: IconName; color: ColorValue; size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </Svg>
  );
}
