// Diagnóstico (Bitlab B5), parte do Android: versão do sistema, espaço livre, internet e permissão de notificações.
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Network from "expo-network";
import * as Notifications from "expo-notifications";
import type { DeviceDiagnostics } from "./deviceDiagnostics";
export type { DeviceDiagnostics } from "./deviceDiagnostics";

async function safe<T>(work: () => Promise<T>): Promise<T | null> { try { return await work(); } catch { return null; } }

export async function collectDeviceDiagnostics(): Promise<DeviceDiagnostics> {
  const release = (Platform.constants as { Release?: unknown } | undefined)?.Release;
  const [freeBytes, network, permission] = await Promise.all([
    safe(() => FileSystem.getFreeDiskStorageAsync()),
    safe(() => Network.getNetworkStateAsync()),
    safe(() => Notifications.getPermissionsAsync()),
  ]);
  return {
    platform: Platform.OS, osVersion: typeof release === "string" ? `Android ${release} (API ${Platform.Version})` : `API ${Platform.Version}`,
    browser: null, online: typeof network?.isConnected === "boolean" ? network.isConnected : null,
    freeBytes: typeof freeBytes === "number" ? freeBytes : null, usedBytes: null, quotaBytes: null,
    notifications: !permission ? null : permission.granted ? "granted" : permission.status === "denied" ? "denied" : "undetermined",
  };
}
