import { useCallback, useEffect, useRef, useState } from "react";
import type { HarnessNativeAssetsResult } from "@hikoo-core/ai-law-contracts";
import {
  Button,
  ConfigSectionCard,
  Notice,
  SaveBoundaryPill,
  StatusBadge,
  useHostSurface,
  useUiBridge,
  useUiLocale,
} from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "../i18n.js";
import { errorText } from "../identity-model.js";

export interface NativeHarnessSectionProps {
  harnessId: string;
  harnessLabel: string;
  initialNativeExtensions?: boolean;
  initialShareNativeAssets?: boolean;
  onJumpHarnessTab?: () => void;
  onChanged?: () => void;
}

export function NativeHarnessSection({
  harnessId,
  harnessLabel,
  initialNativeExtensions = true,
  initialShareNativeAssets = true,
  onJumpHarnessTab,
  onChanged,
}: NativeHarnessSectionProps) {
  useUiLocale();
  const bridge = useUiBridge();
  const surface = useHostSurface();
  const [data, setData] = useState<Partial<HarnessNativeAssetsResult> | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn" | "error" | "info"; text: string } | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!bridge || !harnessId) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setUnavailable(false);
    try {
      const res = await bridge.invoke<HarnessNativeAssetsResult>("harnesses.nativeAssets", { id: harnessId });
      if (seq !== seqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== seqRef.current) return;
      const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "";
      if (code === "NOT_FOUND" || code === "NOT_SUPPORTED" || code === "UNSUPPORTED") {
        setUnavailable(true);
      } else {
        setNotice({ tone: "warn", text: errorText(err) });
      }
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [bridge, harnessId]);

  useEffect(() => {
    setData(null);
    setNotice(null);
    void load();
  }, [load]);

  if (unavailable || !harnessId) return null;

  const nativeExtensions = data?.nativeExtensions ?? initialNativeExtensions;
  const shareNativeAssets = data?.shareNativeAssets ?? initialShareNativeAssets;
  const canToggleNative = data?.isolatedProfile !== false;
  const skills = data?.skills ?? [];
  const mcps = data?.mcps ?? [];
  const plugins = data?.plugins ?? [];
  const warnings = data?.warnings ?? [];

  const toggleOption = async (field: "nativeExtensions" | "shareNativeAssets", next: boolean) => {
    if (!bridge || busyKey) return;
    setBusyKey(field);
    setNotice(null);
    try {
      const res = await bridge.invoke<Partial<HarnessNativeAssetsResult>>("harnesses.setNativeOptions", {
        id: harnessId,
        [field]: next,
      });
      if (res && typeof res === "object") {
        setData((prev) => ({ ...(prev ?? {}), ...res, [field]: next }));
      } else {
        setData((prev) => ({ ...(prev ?? {}), [field]: next }));
      }
      setNotice({
        tone: "ok",
        text:
          field === "shareNativeAssets"
            ? next
              ? pt("path.native.shareOn")
              : pt("path.native.shareOff")
            : next
              ? pt("path.native.extOn")
              : pt("path.native.extOff"),
      });
      onChanged?.();
      void load();
    } catch (err) {
      setNotice({ tone: "error", text: errorText(err) });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSync = async () => {
    if (!bridge || busyKey) return;
    setBusyKey("sync");
    setNotice(null);
    try {
      const res = await bridge.invoke<HarnessNativeAssetsResult>("harnesses.syncNativeAssets", { id: harnessId });
      if (res && typeof res === "object") setData(res);
      setNotice({ tone: "ok", text: pt("path.native.synced", { label: harnessLabel }) });
      onChanged?.();
    } catch (err) {
      setNotice({ tone: "error", text: errorText(err) });
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenHarnessManager = () => {
    if (onJumpHarnessTab) {
      onJumpHarnessTab();
      return;
    }
    if (bridge && surface === "embedded") {
      void bridge.invoke("shell.navigate", { pageId: "harness", itemId: harnessId }).catch(() => undefined);
    }
  };

  return (
    <ConfigSectionCard
      title={pt("path.native.title")}
      count={skills.length + mcps.length + plugins.length}
      subtitle={pt("path.native.sub")}
      badge={<SaveBoundaryPill state="instant" />}
      actions={
        <>
          <Button
            size="small"
            variant="quiet"
            data-action="native-sync"
            busy={busyKey === "sync"}
            disabled={Boolean(busyKey) || loading}
            onClick={() => void handleSync()}
          >
            {pt("path.native.rescan")}
          </Button>
          {(onJumpHarnessTab || surface === "embedded") && (
            <Button size="small" variant="quiet" data-action="jump-harness-detail" onClick={handleOpenHarnessManager}>
              {pt("path.list.goHarness")}
            </Button>
          )}
        </>
      }
    >
      <div className="path-native-stack" data-harness-native={harnessId}>
        <label className={`path-native-toggle${!canToggleNative ? " is-disabled" : ""}`}>
          <input
            type="checkbox"
            data-native-toggle="nativeExtensions"
            checked={nativeExtensions}
            disabled={!canToggleNative || Boolean(busyKey) || loading}
            onChange={(e) => void toggleOption("nativeExtensions", e.target.checked)}
          />
          <span className="path-native-toggle-copy">
            <strong>{pt("path.native.extTitle")}</strong>
            <span className="sp-field-hint">
              {canToggleNative ? pt("path.native.extHint") : pt("path.native.extLockedHint")}
            </span>
          </span>
        </label>

        <label className="path-native-toggle">
          <input
            type="checkbox"
            data-native-toggle="shareNativeAssets"
            checked={shareNativeAssets}
            disabled={Boolean(busyKey) || loading}
            onChange={(e) => void toggleOption("shareNativeAssets", e.target.checked)}
          />
          <span className="path-native-toggle-copy">
            <strong>{pt("path.native.shareTitle")}</strong>
            <span className="sp-field-hint">{pt("path.native.shareHint")}</span>
          </span>
        </label>

        {notice && <Notice tone={notice.tone} text={notice.text} />}
        {warnings.length > 0 && <Notice tone="warn" text={warnings.join("; ")} />}

        <div className="path-native-summary-grid">
          <div className="path-native-bucket">
            <div className="path-native-bucket-head">
              <span>{pt("path.native.bucketSkills")}</span>
              <StatusBadge tone={skills.length && shareNativeAssets ? "ok" : "idle"} plain>{skills.length}</StatusBadge>
            </div>
            {skills.length > 0 ? (
              <ul className="path-native-list">
                {skills.slice(0, 6).map((s) => (
                  <li key={s.id} title={s.sourcePath}>
                    <span className="path-native-item-name">{s.name}</span>
                    <span className="sp-meta">
                      {s.linked === false
                        ? pt("path.native.unshared")
                        : s.origin === "plugin"
                          ? pt("path.native.pluginSymlink")
                          : pt("path.native.symlink")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sp-meta" style={{ margin: 0 }}>{loading ? pt("path.native.scanning") : pt("path.native.noSkills")}</p>
            )}
          </div>

          <div className="path-native-bucket">
            <div className="path-native-bucket-head">
              <span>{pt("path.native.bucketMcps")}</span>
              <StatusBadge tone={mcps.length && shareNativeAssets ? "ok" : "idle"} plain>{mcps.length}</StatusBadge>
            </div>
            {mcps.length > 0 ? (
              <ul className="path-native-list">
                {mcps.slice(0, 6).map((m) => (
                  <li key={m.id} title={m.sourcePath}>
                    <span className="path-native-item-name">{m.name}</span>
                    <span className="sp-meta">{m.linked === false ? pt("path.native.unshared") : pt("path.native.mapped")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sp-meta" style={{ margin: 0 }}>{loading ? pt("path.native.scanning") : pt("path.native.noMcps")}</p>
            )}
          </div>

          <div className="path-native-bucket">
            <div className="path-native-bucket-head">
              <span>{pt("path.native.bucketPlugins")}</span>
              <StatusBadge tone={plugins.length && nativeExtensions ? "working" : "idle"} plain>{plugins.length}</StatusBadge>
            </div>
            {plugins.length > 0 ? (
              <ul className="path-native-list">
                {plugins.slice(0, 6).map((p) => (
                  <li key={`${p.name}:${p.sourcePath}`} title={p.sourcePath}>
                    <span className="path-native-item-name">{p.name}</span>
                    <span className="sp-meta">{pt("path.native.engineOnly")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sp-meta" style={{ margin: 0 }}>{loading ? pt("path.native.scanning") : pt("path.native.noPlugins")}</p>
            )}
          </div>
        </div>
      </div>
    </ConfigSectionCard>
  );
}
