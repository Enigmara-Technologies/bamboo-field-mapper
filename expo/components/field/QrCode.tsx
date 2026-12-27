import qrcode from "qrcode-generator";
import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

interface Props {
  value: string;
  size: number;
  label: string;
}

/** A QR code drawn on the phone itself, so it shows with no internet. Always dark on white: scanners need that in both appearances. */
export function QrCode({ value, size, label }: Props) {
  const drawing = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { n, d };
  }, [value]);
  // Four empty squares around the code, as scanners expect.
  const quiet = 4;
  const side = drawing.n + quiet * 2;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} className="rounded-control bg-white dark:bg-white" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${side} ${side}`}>
        <Path d={drawing.d} fill="#000000" />
      </Svg>
    </View>
  );
}
