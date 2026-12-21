import { useEffect, useState } from "react";
import { Platform, Switch, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useMotionCuesStore } from "../stores/motionCuesStore";
import { motionAvailable, motionSensor } from "../motion/sensor";
/**
 * O modo anti-enjoo usa os sensores do celular: só o app Android o oferece (auditoria 08/12/2026, B47). No site, o controle e o
 * atalho "Conforto durante a leitura" não aparecem; antes o site oferecia a chave e dizia "Disponível no Android com expo-sensors".
 */
export const MOTION_CUES_SUPPORTED = Platform.OS !== "web";

export function MotionCuesControl({ color }: { color: string }) {
 if (!MOTION_CUES_SUPPORTED) return null;
 return <MotionCuesSwitch color={color} />;
}

function MotionCuesSwitch({ color }: { color: string }) {
 const { enabled, hydrated, status, message, setEnabled, setStatus } = useMotionCuesStore();
 const [busy, setBusy] = useState(false);
 useEffect(() => {
  let active = true;
  void motionAvailable().then((available) => {
   if (!active) return;
   setStatus(available ? "available" : "unavailable", available ? "" : "Os sensores de movimento não estão disponíveis neste aparelho.");
  });
  return () => { active = false; };
 }, [setStatus]);
 const toggle = async (value: boolean) => {
  if (!value) { setEnabled(false); return; }
  setBusy(true);
  try {
   const sensor = await motionSensor();
   if (!await sensor.isAvailableAsync()) { setStatus("unavailable", "DeviceMotion indisponível neste aparelho/build. Não foram recebidos dados de movimento."); return; }
   // 07/12/2026: sem pedir "atividade física" (ACTIVITY_RECOGNITION, removida do manifesto para a Play): os sensores de movimento não precisam dela.
   setStatus("checking", "Aguardando dados de movimento…"); setEnabled(true);
  } catch { setStatus("unavailable", "Sensores indisponíveis neste aplicativo."); }
  finally { setBusy(false); }
 };
 return <View style={{ marginTop: 20, gap: 8 }}>
  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
    <Text style={{ color, fontWeight: "600" }}>Modo anti-enjoo</Text>
    <Switch accessibilityLabel="Modo anti-enjoo" value={enabled} disabled={busy || !hydrated} onValueChange={value => { void toggle(value); }} />
  </View>
  <Text style={{ ...typography.caption, color }}>Exibe indicadores de movimento nas bordas da tela durante a leitura.</Text>
  {message ? <Text accessibilityRole="alert" style={{ ...typography.caption, color }}>{message}</Text> : null}
 </View>;
}
