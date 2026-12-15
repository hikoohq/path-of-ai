import {
  isEvaluationFeatureEnabled,
  type EvaluationFeatureMode,
} from "@hikoo-core/ai-law-contracts";

export interface IdentityMoreActionItem {
  id: "evaluate" | "publish";
  label: string;
  onSelect: () => void;
}

export function buildIdentityMoreActions(options: {
  item: { default?: boolean; ref: { identity?: string } };
  surface: string;
  hasBridge: boolean;
  evaluateLabel: string;
  publishLabel: string;
  onEvaluate: () => void;
  onPublish: () => void;
  evaluationMode?: EvaluationFeatureMode;
}): IdentityMoreActionItem[] {
  if (options.item.default || !options.item.ref.identity || options.surface !== "embedded" || !options.hasBridge) {
    return [];
  }
  return [
    ...(isEvaluationFeatureEnabled(options.evaluationMode)
      ? [
          {
            id: "evaluate" as const,
            label: options.evaluateLabel,
            onSelect: options.onEvaluate,
          },
        ]
      : []),
    {
      id: "publish" as const,
      label: options.publishLabel,
      onSelect: options.onPublish,
    },
  ];
}
