import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { inviteFromScan } from "@/lib/field/invite";
import { Camera } from "@/lib/field/native";
import { useT } from "@/lib/i18n";

interface Props {
  onCode: (code: string) => void;
  onBack: () => void;
}

const quiet = "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70";
const main = "min-h-[56px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80";

/** Reads a helper's printed invite code with the camera. Where the camera cannot be used, the code is typed instead. */
export function QrScanner({ onCode, onBack }: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
      <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("regScanTitle")}</Text>
      {Camera ? <Finder onCode={onCode} /> : <Text className="mt-inset flex-1 text-[17px] leading-[24px] text-foreground">{t("regScanMissing")}</Text>}
      <Pressable accessibilityRole="button" onPress={onBack} className={`mt-inset ${quiet}`}>
        <Text className="text-[17px] font-semibold text-foreground">{t("back")}</Text>
      </Pressable>
    </View>
  );
}

function Finder({ onCode }: { onCode: (code: string) => void }) {
  const t = useT();
  const [permission, ask] = Camera!.useCameraPermissions();
  const [wrong, setWrong] = useState(false);
  const found = useRef(false);

  if (!permission) return <View className="mt-inset flex-1 rounded-card bg-muted" />;
  if (!permission.granted) {
    return (
      <View className="mt-inset flex-1">
        <Text className="text-[17px] leading-[24px] text-foreground">{t(permission.canAskAgain ? "regScanPrimer" : "regScanDenied")}</Text>
        {permission.canAskAgain ? (
          <Pressable accessibilityRole="button" onPress={() => ask()} className={`mt-inset ${main}`}>
            <Text className="text-[17px] font-bold text-primary-foreground">{t("regContinue")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  const View_ = Camera!.CameraView;
  return (
    <View className="mt-inset flex-1">
      <View className="flex-1 overflow-hidden rounded-card bg-muted">
        <View_
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (found.current) return;
            const code = inviteFromScan(data);
            if (!code) return setWrong(true);
            found.current = true;
            onCode(code);
          }}
        />
      </View>
      <Text className="mt-item min-h-[22px] text-[15px] leading-[21px] text-destructive">{wrong ? t("regScanWrong") : ""}</Text>
    </View>
  );
}
