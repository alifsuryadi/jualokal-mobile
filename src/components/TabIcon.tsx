import type { ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

export type TabIconName = 'home' | 'bag' | 'shop' | 'chat' | 'user';

/** Path ikon disalin dari simbol `#i-*` di design/prototype.html (viewBox 24, stroke 1.9). */
const shapes: Record<TabIconName, React.ReactNode> = {
  home: <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  bag: (
    <>
      <Path d="M6 7h12l1 14H5z" />
      <Path d="M9 7a3 3 0 0 1 6 0" />
    </>
  ),
  shop: (
    <>
      <Path d="M4 9 5.5 4h13L20 9" />
      <Path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9" />
      <Path d="M5 11v9h14v-9" />
      <Path d="M10 20v-5h4v5" />
    </>
  ),
  chat: <Path d="M4 5h16v11H9l-5 4z" />,
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" />
    </>
  ),
};

export function TabIcon({ name, color, size = 24 }: { name: TabIconName; color: ColorValue; size?: number }) {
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
