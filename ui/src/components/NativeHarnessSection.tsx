import { useCallback, useEffect, useRef, useState } from "react";
import type { HarnessNativeAssetsResult } from "@hikoo-core/ai-law-contracts";
import {
  ActionableErrorNotice,
  Button,
  ConfigSectionCard,
  Notice,
  StatusBadge,
  useHostSurface,
  useUiBridge,
  useUiLocale,
} from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "../i18n.js";
import { domainErrorOverrides } from "../identity-model.js";

export interface NativeHarnessSectionProps {
  harnessId: string;
  harnessLabel: string;
  nativeExtensions?: boolean;
  shareNativeAssets?: boolean;
  disabled?: boolean;
  onNativeOptionChange?: (field: "nativeExtensions" | "shareNativeAssets", next: boolean) => void;
  onJumpHarnessTab?: () => void;
  onChanged?: () => void;
}

export function NativeHarnessSection({
  harnessId,
  harnessLabel,
  nativeExtensions: nativeExtensionsProp,
  shareNativeAssets: shareNativeAssetsProp,
  disabled = false,
  onNativeOptionChange,
  onJumpHarnessTab,
  onChanged,
}: NativeHarnessSectionProps) {
  useUiLocale();
  const bridge = useUiBridge();
  const surface = useHostSurface();
  const [data, setData] = useState<Partial<HarnessNativeAssetsResult> | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn" | "info"; text: string } | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [syncError, setSyncError] = useState<unknown>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!bridge || !harnessId) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setUnavailable(false);
    setLoadFailed(false);
    setLoadError(null);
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
        setData(null);
        setLoadFailed(true);
        setLoadError(err);
      }
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [bridge, harnessId]);

  useEffect(() => {
    setData(null);
    setNotice(null);
    setLoadError(null);
    setSyncError(null);
    setLoadFailed(false);
    void load();
  }, [load]);

  if (unavailable || !harnessId) return null;

  const nativeExtensions = nativeExtensionsProp ?? data?.nativeExtensions ?? true;
  const shareNativeAssets = shareNativeAssetsProp ?? data?.shareNativeAssets ?? true;
  const canToggleNative = data?.isolatedProfile !== false;
  const skills = data?.skills ?? [];
  const mcps = data?.mcps ?? [];
  const plugins = data?.plugins ?? [];
  const warnings = data?.warnings ?? [];
  const scanFailed = !loading && (loadFailed || data === null);
  const renderEmptyStatus = (emptyKey: "path.native.noSkills" | "path.native.noMcps" | "path.native.noPlugins") => {
    if (loading) return pt("path.native.scanning");
    if (scanFailed) {
      return (
        <button type="button" className="path-native-retry" data-action="native-retry" onClick={() => void load()}>
          {pt("path.native.loadFailed")}
        </button>
      );
    }
    return pt(emptyKey);
  };

  const handleSync = async () => {
    if (!bridge || busyKey) return;
    setBusyKey("sync");
    setNotice(null);
    setSyncError(null);
    try {
      const res = await bridge.invoke<HarnessNativeAssetsResult>("harnesses.syncNativeAssets", { id: harnessId });
      if (res && typeof res === "object") setData(res);
      setNotice({ tone: "ok", text: pt("path.native.synced", { label: harnessLabel }) });
      onChanged?.();
    } catch (err) {
      setSyncError(err);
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
        <label className={`path-native-toggle${!canToggleNative || disabled ? " is-disabled" : ""}`}>
          <input
            type="checkbox"
            data-native-toggle="nativeExtensions"
            checked={nativeExtensions}
            disabled={!canToggleNative || disabled || Boolean(busyKey) || loading || !onNativeOptionChange}
            onChange={(e) => onNativeOptionChange?.("nativeExtensions", e.target.checked)}
          />
          <span className="path-native-toggle-copy">
            <strong>{pt("path.native.extTitle")}</strong>
            <span className="sp-field-hint">
              {canToggleNative ? pt("path.native.extHint") : pt("path.native.extLockedHint")}
            </span>
          </span>
        </label>

        <label className={`path-native-toggle${disabled ? " is-disabled" : ""}`}>
          <input
            type="checkbox"
            data-native-toggle="shareNativeAssets"
            checked={shareNativeAssets}
            disabled={disabled || Boolean(busyKey) || loading || !onNativeOptionChange}
            onChange={(e) => onNativeOptionChange?.("shareNativeAssets", e.target.checked)}
          />
          <span className="path-native-toggle-copy">
            <strong>{pt("path.native.shareTitle")}</strong>
            <span className="sp-field-hint">{pt("path.native.shareHint")}</span>
          </span>
        </label>

        {notice && <Notice tone={notice.tone} text={notice.text} />}
        {loadError != null && (
          <ActionableErrorNotice
            error={loadError}
            overrides={domainErrorOverrides()}
            onRetry={() => void load()}
          />
        )}
        {syncError != null && (
          <ActionableErrorNotice
            error={syncError}
            overrides={domainErrorOverrides()}
            onRetry={() => void handleSync()}
          />
        )}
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
              <p className="sp-meta" style={{ margin: 0 }}>{renderEmptyStatus("path.native.noSkills")}</p>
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
              <p className="sp-meta" style={{ margin: 0 }}>{renderEmptyStatus("path.native.noMcps")}</p>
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
              <p className="sp-meta" style={{ margin: 0 }}>{renderEmptyStatus("path.native.noPlugins")}</p>
            )}
          </div>
        </div>
      </div>
    </ConfigSectionCard>
  );
}
