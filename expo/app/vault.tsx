import { Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Linking, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuAction } from "@/components/field/MenuAction";
import { AccountNeeded } from "@/components/field/AccountNeeded";
import { ConfirmDelete } from "@/components/field/ConfirmDelete";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { fileLink, loadVault, removeFile, uploadFile, type Picked, type VaultView } from "@/lib/field/account";
import { useHelper } from "@/lib/field/helperSession";
import { DocumentPicker, ImagePicker } from "@/lib/field/native";
import { useField } from "@/lib/field/store";
import { allowedFile, canUploadVault, formatSize, leftToUpload, mayRemove, VAULT_CATEGORIES, VAULT_MIME, type VaultCategory, type VaultFile } from "@/lib/field/vault";
import { success, tick } from "@/lib/haptics";
import { useT, type Key } from "@/lib/i18n";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const main = "min-h-[56px] flex-row items-center justify-center gap-stack rounded-control bg-primary px-4";
const quiet = "min-h-[56px] flex-row items-center justify-center gap-stack rounded-control bg-secondary px-4";
const categoryText: Key[] = ["vaultCat0", "vaultCat1", "vaultCat2", "vaultCat3", "vaultCat4", "vaultCat5", "vaultCat6"];

/**
 * The signed-in person's file vault at BST: their own documents and those shared with them. They open a document,
 * add one from the phone or photograph one, and remove what they added themselves. The list is fetched each time
 * and held on this screen only; nothing here is written to the phone.
 */
export default function VaultScreen() {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const helper = useHelper();
  const locale = useField().settings.language;
  const [view, setView] = useState<VaultView | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Picked[] | null>(null);
  const [removing, setRemoving] = useState<VaultFile | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem(null);
    const res = await loadVault();
    setLoading(false);
    if ("problem" in res) return setProblem(res.problem === "offline" ? "hOffline" : "vaultLoadFailed");
    setView(res);
  }, []);
  useEffect(() => {
    if (helper.status === "in") load();
    else setView(null);
  }, [helper.status, load]);

  const openFile = async (file: VaultFile) => {
    const link = await fileLink(file);
    if (link === "offline" || link === "failed") return void toast.show({ message: t(link === "offline" ? "hOffline" : "vaultOpenFailed") });
    Linking.openURL(link).catch(() => toast.show({ message: t("vaultOpenFailed") }));
  };

  const pick = async () => {
    if (!DocumentPicker) return void toast.show({ message: t("vaultPickMissing") });
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: VAULT_MIME, multiple: true, copyToCacheDirectory: true });
      if (res.canceled) return;
      const good = res.assets.filter((a) => allowedFile(a.name));
      if (good.length < res.assets.length) toast.show({ message: t("vaultWrongType") });
      if (good.length) setPicked(good.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType ?? "", size: a.size ?? null })));
    } catch {
      toast.show({ message: t("vaultUploadFailed") });
    }
  };
  const photograph = async () => {
    if (!ImagePicker) return void toast.show({ message: t("cameraMissing") });
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return void toast.show({ message: t("cameraDenied") });
      const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7, exif: false });
      const shot = res.canceled ? null : res.assets[0];
      if (!shot) return;
      // Digits only: 20261227143000.
      const stamp = new Date().toISOString().slice(0, 19).replace(/\D/g, "");
      setPicked([{ uri: shot.uri, name: `document-${stamp}.jpg`, type: shot.mimeType ?? "image/jpeg", size: shot.fileSize ?? null }]);
    } catch {
      toast.show({ message: t("vaultUploadFailed") });
    }
  };
  const remove = async (file: VaultFile) => {
    const result = await removeFile(file);
    toast.show({ message: t(result === "ok" ? "vaultDeleted" : result === "offline" ? "hOffline" : "vaultDeleteFailed") });
    if (result === "ok") load();
  };

  if (helper.status !== "in") {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: t("homeVault") }} />
        <MenuAction />
        {helper.status === "out" ? <AccountNeeded /> : null}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t("homeVault") }} />
      <MenuAction />
      <FlatList
        data={view?.files ?? []}
        keyExtractor={(f) => f.id}
        contentInsetAdjustmentBehavior="automatic"
        refreshing={loading && view != null}
        onRefresh={load}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 }}
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        ListHeaderComponent={view && !view.canUpload ? <Text className="mb-item text-[15px] leading-[21px] text-muted-foreground">{t("vaultNoUpload")}</Text> : undefined}
        ListEmptyComponent={
          problem ? (
            <View>
              <Text className="text-[17px] leading-[24px] text-foreground">{t(problem)}</Text>
              <Pressable accessibilityRole="button" disabled={loading} onPress={load} className={`mt-inset ${main} active:opacity-80`}>
                <Text className="text-[17px] font-bold text-primary-foreground">{t("termsRetry")}</Text>
              </Pressable>
            </View>
          ) : view ? (
            <View>
              <Text className="text-[17px] font-semibold text-foreground">{t("vaultEmptyTitle")}</Text>
              <Text className="mt-inline text-[15px] leading-[21px] text-muted-foreground">{t("vaultEmptyBody")}</Text>
            </View>
          ) : (
            // The shape of the list, while it is fetched.
            <View className="gap-item">
              {[0, 1, 2].map((i) => <View key={i} className="h-[64px] rounded-control bg-muted" />)}
            </View>
          )
        }
        renderItem={({ item }) => (
          <View className="min-h-[68px] flex-row items-center gap-stack">
            <Pressable accessibilityRole="button" accessibilityLabel={t("vaultOpen").replace("{name}", item.title)} onPress={() => openFile(item)} className="min-h-[68px] flex-1 flex-row items-center gap-item py-stack active:bg-secondary">
              <SymbolView {...symbolProps("doc.text")} size={24} tintColor={c.foreground} />
              <View className="flex-1">
                <Text numberOfLines={2} className="text-[17px] font-semibold leading-[22px] text-foreground">{item.title}</Text>
                <Text className="text-[15px] leading-[21px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                  {[new Date(item.at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }), formatSize(item.size)].filter(Boolean).join(" · ")}
                </Text>
                {item.shared || item.teamUpload ? (
                  <Text className="text-[13px] font-semibold leading-[18px] text-primary">
                    {item.shared ? (item.sharedBy ? t("vaultShared").replace("{name}", item.sharedBy) : t("vaultSharedPlain")) : t("vaultTeam")}
                  </Text>
                ) : null}
              </View>
            </Pressable>
            {view && mayRemove(item, view.uid) ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${t("delete")} ${item.title}`} onPress={() => setRemoving(item)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-control active:bg-secondary">
                <SymbolView {...symbolProps("trash", { android: "delete" })} size={22} tintColor={c.destructive} />
              </Pressable>
            ) : null}
          </View>
        )}
      />
      {view?.canUpload ? (
        <View className="gap-item bg-background px-margin pt-item" style={{ paddingBottom: insets.bottom + 16 }}>
          <Pressable accessibilityRole="button" onPress={pick} className={`${main} active:opacity-80`}>
            <SymbolView {...symbolProps("doc.badge.plus", { android: "note_add" })} size={22} tintColor={c.primaryForeground} />
            <Text className="text-[17px] font-bold text-primary-foreground">{t("vaultAdd")}</Text>
          </Pressable>
          {Platform.OS === "web" ? null : (
            <Pressable accessibilityRole="button" onPress={photograph} className={`${quiet} active:opacity-70`}>
              <SymbolView {...symbolProps("camera")} size={22} tintColor={c.foreground} />
              <Text className="text-[17px] font-semibold text-foreground">{t("vaultPhoto")}</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      <UploadSheet
        files={picked}
        onClose={() => setPicked(null)}
        onDone={() => {
          setPicked(null);
          load();
        }}
        locale={locale}
      />
      <ConfirmDelete
        open={removing != null}
        title={t("vaultDeleteAsk")}
        unsent={false}
        sureBody={t("vaultDeleteSure")}
        onClose={() => setRemoving(null)}
        onDelete={() => {
          if (removing) remove(removing);
        }}
      />
    </View>
  );
}

function UploadSheet({ files, onClose, onDone, locale }: { files: Picked[] | null; onClose: () => void; onDone: () => void; locale: "en" | "fil" }) {
  const t = useT();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [category, setCategory] = useState<VaultCategory>(VAULT_CATEGORIES[0]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  // The documents of this pick that have already arrived: trying again sends only the others.
  const [arrived, setArrived] = useState<string[]>([]);

  useEffect(() => {
    setArrived([]);
    // A new pick starts with the box empty: the permission is confirmed for these documents, not for earlier ones.
    setConfirmed(false);
    setProblem(null);
    setBusy(false);
  }, [files]);

  const ready = canUploadVault(confirmed, files?.length ?? 0, busy);
  const upload = async () => {
    if (!files || !ready) return;
    setBusy(true);
    setProblem(null);
    const up = [...arrived];
    for (const file of leftToUpload(files, arrived)) {
      const result = await uploadFile(file, category, locale);
      if (result === "ok") {
        up.push(file.uri);
        setArrived([...up]);
      } else {
        setBusy(false);
        return setProblem(result === "offline" ? "hOffline" : result === "refused" ? "vaultRefused" : "vaultUploadFailed");
      }
    }
    setBusy(false);
    success();
    toast.show({ message: t("vaultUploaded") });
    onDone();
  };

  return (
    <Modal visible={files != null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView testID="vault-upload" className="flex-1 bg-background" contentContainerStyle={{ paddingTop: Platform.OS === "ios" ? 24 : insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, flexGrow: 1 }}>
        <Text className="text-[28px] font-bold leading-[34px] text-foreground">{t("vaultUploadTitle")}</Text>
        <View className="mt-item">
          {(files ?? []).map((f) => (
            <View key={f.uri} className="flex-row items-center gap-stack">
              <Text className="flex-1 text-[17px] leading-[24px] text-foreground">{f.name}</Text>
              {arrived.includes(f.uri) ? (
                <View testID="vault-arrived" accessibilityLabel={t("vaultUploaded")}>
                  <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.primary} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
        <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{t("vaultKind")}</Text>
        <View className="flex-row flex-wrap gap-stack">
          {VAULT_CATEGORIES.map((value, i) => {
            const on = category === value;
            return (
              <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => { tick(); setCategory(value); }} className={on ? "min-h-[44px] items-center justify-center rounded-control bg-primary px-inset" : "min-h-[44px] items-center justify-center rounded-control bg-secondary px-inset active:opacity-70"}>
                <Text className={on ? "text-[15px] font-bold text-primary-foreground" : "text-[15px] font-semibold text-foreground"}>{t(categoryText[i])}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text className="mb-stack mt-group text-[15px] font-semibold text-muted-foreground">{t("vaultConsentTitle")}</Text>
        <Text className="text-[15px] leading-[21px] text-foreground">{t("vaultConsentBody")}</Text>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: confirmed }}
          onPress={() => {
            tick();
            setConfirmed((v) => !v);
          }}
          className="mt-stack min-h-[56px] flex-row gap-item py-item active:opacity-70"
        >
          <View className={confirmed ? "h-[28px] w-[28px] items-center justify-center rounded-[6px] bg-primary" : "h-[28px] w-[28px] rounded-[6px] border-2 border-muted-foreground"}>
            {confirmed ? <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.primaryForeground} /> : null}
          </View>
          <Text className="flex-1 text-[17px] leading-[24px] text-foreground">{t("vaultConsentBox")}</Text>
        </Pressable>
        {problem ? <Text className="mt-inset text-[15px] font-semibold leading-[21px] text-destructive">{t(problem)}</Text> : null}
        <View className="min-h-[24px] flex-1" />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={upload} className={ready ? `${main} active:opacity-80` : `${main} opacity-40`}>
          <Text className="text-[17px] font-bold text-primary-foreground">{t(busy ? "vaultUploading" : "vaultUpload")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} className={`mt-item ${quiet} active:opacity-70`}>
          <Text className="text-[17px] font-semibold text-foreground">{t("cancel")}</Text>
        </Pressable>
      </ScrollView>
    </Modal>
  );
}
