import { useEffect, useId, useState } from "react";
import { ActionableErrorNotice, Button, Field, LightDialog, Notice, useUiLocale } from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "../i18n.js";
import { domainErrorOverrides, type IdentityItem } from "../identity-model.js";

export interface CopyIdentityDrawerProps {
  target: IdentityItem | null;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (newId: string, name: string) => void;
}

export function CopyIdentityDrawer({
  target,
  busy,
  error,
  onClose,
  onSubmit,
}: CopyIdentityDrawerProps) {
  useUiLocale();
  const idPrefix = useId();
  const [cached, setCached] = useState<IdentityItem | null>(target);
  const [newId, setNewId] = useState("");
  const [copyName, setCopyName] = useState("");

  useEffect(() => {
    if (!target) return;
    setCached(target);
    setNewId("");
    setCopyName(pt("path.drawer.copySuffix", { name: target.name }));
  }, [target]);

  const shown = target ?? cached;
  const defaultCopyName = shown ? pt("path.drawer.copySuffix", { name: shown.name }) : "";
  const hasDraft = Boolean(newId.trim()) || (Boolean(shown) && copyName !== defaultCopyName);

  return (
    <LightDialog
      open={Boolean(target)}
      onClose={onClose}
      closeOnBackdrop={!hasDraft}
      onExited={() => {
        if (!target) setCached(null);
      }}
      size="sm"
      busy={busy}
      eyebrow={pt("path.drawer.copyEyebrow")}
      title={shown ? pt("path.drawer.copyTitle", { name: shown.name }) : undefined}
      footer={
        shown ? (
          <>
            <Button size="small" disabled={busy} onClick={onClose}>
              {pt("path.editor.cancel")}
            </Button>
            <Button size="small" variant="primary" type="submit" form="copy-identity-form" busy={busy}>
              {pt("path.drawer.copySubmit")}
            </Button>
          </>
        ) : undefined
      }
    >
      {shown && (
        <div className="path-drawer-form">
          <form
            className="sp-form"
            id="copy-identity-form"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit(newId, copyName);
            }}
          >
            <Notice tone="info" text={pt("path.drawer.copyNotice")} />
            <div className="sp-form-row">
              <Field label={pt("path.drawer.newId")} htmlFor={`${idPrefix}-new-id`} required>
                <input
                  id={`${idPrefix}-new-id`}
                  className="sp-input sp-input--mono"
                  name="newId"
                  data-drawer-autofocus=""
                  placeholder={pt("path.drawer.newIdPlaceholder")}
                  value={newId}
                  required
                  onChange={(event) => setNewId(event.target.value)}
                />
              </Field>
              <Field label={pt("path.drawer.copyName")} htmlFor={`${idPrefix}-copy-name`}>
                <input
                  id={`${idPrefix}-copy-name`}
                  className="sp-input"
                  name="copyName"
                  value={copyName}
                  onChange={(event) => setCopyName(event.target.value)}
                />
              </Field>
            </div>
            {error != null && error !== "" && (
              <div className="path-drawer-error" role="alert">
                <ActionableErrorNotice error={error} overrides={domainErrorOverrides()} />
              </div>
            )}
          </form>
        </div>
      )}
    </LightDialog>
  );
}

export interface RemoveIdentityDrawerProps {
  target: IdentityItem | null;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (removeBrowsers: boolean) => void;
}

export function RemoveIdentityDrawer({
  target,
  busy,
  error,
  onClose,
  onSubmit,
}: RemoveIdentityDrawerProps) {
  useUiLocale();
  const [cached, setCached] = useState<IdentityItem | null>(target);
  const [removeBrowsers, setRemoveBrowsers] = useState(false);

  useEffect(() => {
    if (!target) return;
    setCached(target);
    setRemoveBrowsers(false);
  }, [target]);

  const shown = target ?? cached;

  return (
    <LightDialog
      open={Boolean(target)}
      onClose={onClose}
      onExited={() => {
        if (!target) setCached(null);
      }}
      size="sm"
      busy={busy}
      eyebrow={pt("path.drawer.removeEyebrow")}
      title={shown ? pt("path.drawer.removeTitle", { name: shown.name }) : undefined}
      footer={
        shown ? (
          <>
            <Button size="small" disabled={busy} onClick={onClose}>
              {pt("path.editor.cancel")}
            </Button>
            <Button size="small" variant="danger" type="submit" form="remove-identity-form" busy={busy}>
              {pt("path.drawer.removeSubmit")}
            </Button>
          </>
        ) : undefined
      }
    >
      {shown && (
        <div className="path-drawer-form">
          <form
            className="sp-form"
            id="remove-identity-form"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit(removeBrowsers);
            }}
          >
            <Notice
              tone="warn"
              title={pt("path.drawer.removeConfirmTitle", { name: shown.name })}
              text={pt("path.drawer.removeConfirmText")}
            />
            <label className="sp-check">
              <input
                type="checkbox"
                name="removeBrowsers"
                checked={removeBrowsers}
                onChange={(event) => setRemoveBrowsers(event.target.checked)}
              />
              <span>{pt("path.drawer.removeBrowsers")}</span>
            </label>
            {error != null && error !== "" && (
              <div className="path-drawer-error" role="alert">
                <ActionableErrorNotice error={error} overrides={domainErrorOverrides()} />
              </div>
            )}
          </form>
        </div>
      )}
    </LightDialog>
  );
}
