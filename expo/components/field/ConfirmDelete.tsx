import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { deleteFlow, type DeleteStep } from "@/lib/field/rules";
import { useT } from "@/lib/i18n";

interface Props {
  open: boolean;
  title: string;
  /** True when something in this delete has not reached the server yet. */
  unsent: boolean;
  /** What the last confirmation says, when the thing deleted is not a record. */
  sureBody?: string;
  onClose: () => void;
  onDelete: () => void;
}

/**
 * Deleting from the phone always takes two confirmations. The second screen puts "Keep it" where "Delete" was,
 * so tapping twice in the same place never deletes.
 */
export function ConfirmDelete({ open, title, unsent, sureBody, onClose, onDelete }: Props) {
  const t = useT();
  const [step, setStep] = useState<DeleteStep>("closed");

  useEffect(() => {
    setStep(open ? deleteFlow("closed", "ask").step : "closed");
  }, [open]);

  const confirm = () => {
    const next = deleteFlow(step, "confirm");
    setStep(next.step);
    if (next.remove) {
      onDelete();
      onClose();
    }
  };
  const second = step === "second";

  return (
    <Modal visible={open && step !== "closed"} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/60 px-margin">
        <View className="w-full max-w-[420px] rounded-card bg-background p-margin">
          <Text className="text-[22px] font-bold text-foreground">{second ? t("deleteSure") : title}</Text>
          <Text className={second && unsent ? "mt-stack text-[17px] font-semibold text-destructive" : "mt-stack text-[17px] text-muted-foreground"}>
            {second ? (sureBody ?? (unsent ? t("deleteSureUnsent") : t("deleteSureSent"))) : t("deleteAskBody")}
          </Text>
          <View className="mt-group gap-item">
            <Pressable
              accessibilityRole="button"
              onPress={second ? onClose : confirm}
              className={second ? "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70" : "min-h-[56px] items-center justify-center rounded-control bg-destructive px-4 active:opacity-80"}
            >
              <Text className={second ? "text-[17px] font-semibold text-foreground" : "text-[17px] font-semibold text-destructive-foreground"}>
                {second ? t("keep") : t("delete")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={second ? confirm : onClose}
              className={second ? "min-h-[56px] items-center justify-center rounded-control bg-destructive px-4 active:opacity-80" : "min-h-[56px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70"}
            >
              <Text className={second ? "text-[17px] font-semibold text-destructive-foreground" : "text-[17px] font-semibold text-foreground"}>
                {second ? t("deleteForever") : t("cancel")}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
