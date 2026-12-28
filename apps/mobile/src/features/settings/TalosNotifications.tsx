import { executeConnectedEnvironmentHttpRequest } from "@t3tools/client-runtime/state/environmentHttpAuth";
import { createEnvironmentCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { AppText } from "../../components/ui/AppText";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

const register = createEnvironmentCommand(connectionAtomRuntime, {
  label: "talosPush",
  execute: (device: string | null) =>
    executeConnectedEnvironmentHttpRequest({
      group: "connect",
      method: "POST",
      url: (urls) => urls.talosPush(),
      timeoutMs: 8000,
      requestInit: { redirect: "error" },
      request: ({ client, headers }) => client.talosPush({ headers, payload: { device } }),
    }),
});
const preference = (id: EnvironmentId) => "talos.push." + id;
const updating = new Set<EnvironmentId>();
async function update(id: EnvironmentId, enabled: boolean, observed?: string) {
  if (updating.has(id)) return false;
  updating.add(id);
  try {
    const device = enabled
      ? (observed ?? (await Notifications.getDevicePushTokenAsync()).data)
      : null;
    if (enabled && (typeof device !== "string" || !/^([0-9a-f]{2}){1,256}$/.test(device)))
      return false;
    const result = await Effect.runPromise(
      register.run(appAtomRegistry, { environmentId: id, input: device }),
    );
    if (result.enabled !== enabled) return false;
    if (enabled) await SecureStore.setItemAsync(preference(id), "on");
    else await SecureStore.deleteItemAsync(preference(id));
    return true;
  } catch {
    return false;
  } finally {
    updating.delete(id);
  }
}

export function TalosPushRegistration() {
  const { savedConnectionsById } = useSavedRemoteConnections();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refresh APNs registrations when iOS rotates the token or resumes the app
  useEffect(() => {
    const refresh = async (token?: string) => {
      const granted = (await Notifications.getPermissionsAsync()).granted;
      for (const { environmentId } of Object.values(savedConnectionsById)) {
        if ((await SecureStore.getItemAsync(preference(environmentId))) === "on")
          await update(environmentId, granted, token);
      }
    };
    const sync = (token?: string) => void refresh(token).catch(() => undefined);
    const listener = Notifications.addPushTokenListener((token) => sync(token.data));
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    sync();
    return () => {
      listener.remove();
      foreground.remove();
    };
  }, [savedConnectionsById]);
  return null;
}

function DeviceRow({ id, label }: { id: EnvironmentId; label: string }) {
  const gt = useGT();
  const [enabled, setEnabled] = useState(() => SecureStore.getItem(preference(id)) === "on");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(value: boolean) {
    setBusy(true);
    const allowed =
      !value ||
      (await Notifications.requestPermissionsAsync().then(
        (result) => result.granted,
        () => false,
      ));
    if (!allowed) {
      setError(gt`Enable notifications in system Settings to show ongoing agent activity.`);
    } else if (await update(id, value)) {
      setEnabled(value);
      setError("");
    } else {
      setError(gt`The request failed. Try again.`);
    }
    setBusy(false);
  }
  return (
    <SettingsSwitchRow
      icon="bell.badge"
      label={label}
      value={enabled}
      disabled={busy}
      subtitle={error}
      onValueChange={(value) => void change(value)}
    />
  );
}

export function TalosNotifications() {
  const gt = useGT();
  const { savedConnectionsById } = useSavedRemoteConnections();
  const connections = Object.values(savedConnectionsById);
  return (
    <SettingsScreen title={gt`Notifications`}>
      <ScreenScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-4 px-5 pt-4"
      >
        <AppText className="text-base text-foreground-muted">
          {connections.length ? gt`Agent activity` : gt`No environments connected yet.`}
        </AppText>
        {connections.length > 0 && (
          <SettingsSection title={gt`Environments`}>
            {connections.map((c) => (
              <DeviceRow key={c.environmentId} id={c.environmentId} label={c.environmentLabel} />
            ))}
          </SettingsSection>
        )}
      </ScreenScrollView>
    </SettingsScreen>
  );
}
