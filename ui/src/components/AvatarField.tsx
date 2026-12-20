import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ActionableErrorNotice,
  AvatarBadge,
  Button,
  Field,
  Notice,
  prepareAvatarUpload,
  resolveAvatarSrc,
  useUiBridge,
  useUiLocale,
  type AvatarBadgeTone,
} from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "../i18n.js";
import { domainErrorOverrides } from "../identity-model.js";

interface AvatarFieldProps {
  id: string;
  value: string;
  displayName: string;
  tone: AvatarBadgeTone;
  readOnly: boolean;
  onChange: (next: string) => void;
  onUploadingChange?: (busy: boolean) => void;
}

export function AvatarField({
  id,
  value,
  displayName,
  tone,
  readOnly,
  onChange,
  onUploadingChange,
}: AvatarFieldProps) {
  useUiLocale();
  const bridge = useUiBridge();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const trimmed = value.trim();
  const invalidUri =
    trimmed.length > 0 && (trimmed.startsWith("vortex://") || resolveAvatarSrc(trimmed) === null);

  const handleFilePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadError(null);

    if (!bridge) {
      setUploadError(pt("path.avatar.errNoBridge"));
      return;
    }

    setUploading(true);
    onUploadingChange?.(true);
    try {
      const prepared = await prepareAvatarUpload(file);
      const res = await bridge.invoke<{ uri: string }>("avatars.import", {
        dataBase64: prepared.dataBase64,
        mimeType: prepared.mimeType,
      });
      if (!mountedRef.current) return;
      if (typeof res?.uri === "string" && res.uri.trim()) {
        onChange(res.uri.trim());
      } else {
        setUploadError(pt("path.avatar.errEmptyUri"));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setUploadError(err);
    } finally {
      if (mountedRef.current) {
        setUploading(false);
        onUploadingChange?.(false);
      }
    }
  };

  if (readOnly) {
    return (
      <Field label={pt("path.avatar.label")}>
        <div className="path-avatar-row">
          <AvatarBadge src={trimmed || undefined} name={displayName} size="l" tone={tone} />
          <span className="sp-field-hint">{pt("path.avatar.lockedHint")}</span>
        </div>
      </Field>
    );
  }

  return (
    <Field label={pt("path.avatar.labelOpt")} htmlFor={id} hint={pt("path.avatar.hint")}>
      <div className="path-avatar-editor">
        <AvatarBadge src={trimmed || undefined} name={displayName} size="xl" tone={tone} />
        <div className="path-avatar-controls">
          <div className="path-avatar-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="path-visually-hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => void handleFilePicked(event)}
            />
            <Button size="small" busy={uploading} onClick={() => fileInputRef.current?.click()}>
              {pt("path.avatar.upload")}
            </Button>
            <Button
              size="small"
              variant="quiet"
              disabled={!trimmed || uploading}
              onClick={() => {
                setUploadError(null);
                onChange("");
              }}
            >
              {pt("path.avatar.clear")}
            </Button>
          </div>
          <input
            id={id}
            className="sp-input sp-input--mono"
            name="avatar"
            value={value}
            disabled={uploading}
            placeholder={pt("path.avatar.placeholder")}
            onChange={(event) => {
              setUploadError(null);
              onChange(event.target.value);
            }}
          />
          {invalidUri && <Notice tone="warn" text={pt("path.avatar.invalidUri")} />}
          {uploadError != null && (
            <ActionableErrorNotice error={uploadError} overrides={domainErrorOverrides()} />
          )}
        </div>
      </div>
    </Field>
  );
}
