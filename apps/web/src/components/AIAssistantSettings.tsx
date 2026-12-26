import { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  Wifi,
  XCircle,
} from "lucide-react";
import type { AIAssistantProvider, AIAssistantSettings } from "@photrail/shared";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import * as api from "@/api";

const PROVIDERS: {
  id: AIAssistantProvider;
  labelKey: MessageKey;
  base: string;
  model: string;
  hintKey: MessageKey;
}[] = [
  {
    id: "deepseek",
    labelKey: "assistant.settings.provider.deepseek",
    base: "https://api.deepseek.com",
    model: "deepseek-chat",
    hintKey: "assistant.settings.provider.deepseekHint",
  },
  {
    id: "anthropic",
    labelKey: "assistant.settings.provider.anthropic",
    base: "",
    model: "claude-sonnet-5-5",
    hintKey: "assistant.settings.provider.anthropicHint",
  },
  {
    id: "compatible",
    labelKey: "assistant.settings.provider.compatible",
    base: "",
    model: "",
    hintKey: "assistant.settings.provider.compatibleHint",
  },
];

interface Props {
  settings?: AIAssistantSettings;
  onSaved: (settings: AIAssistantSettings) => void;
  onCancel?: () => void;
  onDeleted?: () => void;
}

export function AIAssistantSettingsForm({ settings, onSaved, onCancel, onDeleted }: Props) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { t } = useLocale();
  const initialProvider = (settings?.provider || "deepseek") as AIAssistantProvider;
  const [provider, setProvider] = useState<AIAssistantProvider>(initialProvider);
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? "");
  const [model, setModel] = useState(settings?.model ?? "");
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testState, setTestState] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setProvider((settings?.provider || "deepseek") as AIAssistantProvider);
    setBaseUrl(settings?.baseUrl ?? "");
    setModel(settings?.model ?? "");
    setApiKey("");
  }, [settings]);

  // 任何字段改动都会让上一次测试结果失效，避免显示过期的「连接成功」。
  useEffect(() => {
    setTestState(null);
  }, [provider, baseUrl, model, apiKey]);

  const preset = PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0];

  function buildPayload() {
    return {
      provider,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      apiKey: apiKey.trim(),
    };
  }

  function validate(): string | null {
    if (!settings?.configured && !apiKey.trim()) {
      return t("assistant.settings.validation.apiKey");
    }
    if (provider === "compatible" && (!baseUrl.trim() || !model.trim())) {
      return t("assistant.settings.validation.customBaseUrl");
    }
    if (!model.trim()) {
      return t("assistant.settings.validation.model");
    }
    return null;
  }

  async function testConnection() {
    const problem = validate();
    if (problem) {
      toast(problem, "error");
      setTestState({ ok: false, text: problem });
      return;
    }
    setTesting(true);
    setTestState(null);
    try {
      const res = await api.testAIAssistantSettings(buildPayload());
      const label = res.model || model.trim() || t("assistant.settings.defaultModel");
      setTestState({
        ok: true,
        text:
          typeof res.latencyMs === "number"
            ? t("assistant.settings.testSuccessWithLatency", {
                label,
                latency: res.latencyMs,
              })
            : t("assistant.settings.testSuccess", { label }),
      });
      toast(t("assistant.settings.testSuccessToast"));
    } catch (err) {
      const message = err instanceof Error ? err.message : t("assistant.settings.connectFailed");
      setTestState({ ok: false, text: message });
      toast(message, "error");
    } finally {
      setTesting(false);
    }
  }

  function changeProvider(next: AIAssistantProvider) {
    const nextPreset = PROVIDERS.find((item) => item.id === next) ?? PROVIDERS[0];
    const current = PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0];
    setProvider(next);
    if (!baseUrl || baseUrl === current.base) setBaseUrl(nextPreset.base);
    if (!model || model === current.model) setModel(nextPreset.model);
  }

  async function save() {
    const problem = validate();
    if (problem) {
      toast(problem, "error");
      setTestState({ ok: false, text: problem });
      return;
    }
    setSaving(true);
    setTestState(null);
    try {
      // 服务端会先做连通性测试，通过后才会保存；失败时配置不会落库。
      const res = await api.saveAIAssistantSettings(buildPayload());
      toast(t("assistant.settings.savedToast"));
      setApiKey("");
      onSaved(res.settings);
    } catch (err) {
      const message = err instanceof Error ? err.message : t("assistant.settings.saveFailed");
      setTestState({ ok: false, text: message });
      toast(message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function removeConfig() {
    const okToDelete = await confirm({
      title: t("assistant.settings.confirmDelete.title"),
      description: t("assistant.settings.confirmDelete.description"),
      confirmText: t("assistant.settings.confirmDelete.confirm"),
      tone: "danger",
    });
    if (!okToDelete) return;
    setDeleting(true);
    try {
      await api.deleteAIAssistantSettings();
      toast(t("assistant.settings.deletedToast"));
      onDeleted?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.settings.deleteFailed"), "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="label">{t("assistant.settings.providerLabel")}</p>
        <div className="grid grid-cols-3 gap-2">
          {PROVIDERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => changeProvider(item.id)}
              className={cn(
                "rounded-xl border px-2 py-2.5 text-[12px] font-semibold transition",
                provider === item.id
                  ? "border-ink bg-mist text-ink-soft"
                  : "border-line bg-paper text-ink-soft hover:bg-cream",
              )}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone">{t(preset.hintKey)}</p>
      </div>

      <div>
        <label className="label" htmlFor="ai-base-url">
          Base URL
        </label>
        <input
          id="ai-base-url"
          className="field"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder={preset.base || "https://your-provider.example.com/v1"}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <div>
        <label className="label" htmlFor="ai-model">
          {t("assistant.settings.modelName")}
        </label>
        <input
          id="ai-model"
          className="field"
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder={preset.model || t("assistant.settings.modelPlaceholder")}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <div>
        <label className="label" htmlFor="ai-api-key">
          {t("assistant.settings.apiKeyLabel")}
        </label>
        <input
          id="ai-api-key"
          type="password"
          className="field"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={
            settings?.configured
              ? t("assistant.settings.savedKeyPlaceholder", {
                  hint: settings.keyHint || t("assistant.settings.keyFallback"),
                })
              : t("assistant.settings.apiKeyPlaceholder")
          }
          autoComplete="new-password"
          spellCheck={false}
        />
        <p className="mt-1.5 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-stone">
          <KeyRound size={12} className="mt-0.5 shrink-0" />
          {t("assistant.settings.apiKeyHint")}
        </p>
      </div>

      <div className="rounded-xl bg-cream px-3 py-2.5 text-[10.5px] leading-relaxed text-stone">
        <p className="flex items-start gap-1.5">
          <ShieldCheck size={13} className="mt-0.5 shrink-0 text-ink-soft" />
          {t("assistant.settings.costWarning")}
        </p>
      </div>

      <div className="space-y-2 pt-1">
        {testState && (
          <p
            role="status"
            className={cn(
              "flex items-start gap-1.5 rounded-lg bg-cream px-2.5 py-2 text-[10.5px] leading-relaxed",
              testState.ok ? "text-ink-soft" : "text-like",
            )}
          >
            {testState.ok ? (
              <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
            ) : (
              <XCircle size={13} className="mt-0.5 shrink-0" />
            )}
            <span className="min-w-0 break-words">{testState.text}</span>
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {settings?.configured && (
            <button
              type="button"
              onClick={removeConfig}
              disabled={deleting || saving || testing}
              className="btn-ghost btn-sm mr-auto text-like hover:text-like"
            >
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              {t("assistant.settings.deleteConfig")}
            </button>
          )}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="btn-outline btn-sm"
              disabled={saving || testing}
            >
              {t("assistant.settings.cancel")}
            </button>
          )}
          <button
            type="button"
            onClick={testConnection}
            disabled={saving || testing || deleting}
            className="btn-outline btn-sm"
          >
            {testing ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Wifi size={14} />
            )}
            {testing ? t("assistant.settings.testing") : t("assistant.settings.testConnection")}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || testing || deleting}
            className="btn-primary btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {saving
              ? t("assistant.settings.testingAndSaving")
              : settings?.configured
                ? t("assistant.settings.testAndSave")
                : t("assistant.settings.testAndEnable")}
          </button>
        </div>
      </div>
    </div>
  );
}
