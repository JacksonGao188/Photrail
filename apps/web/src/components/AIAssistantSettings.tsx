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
import { cn } from "@/lib/utils";
import * as api from "@/api";

const PROVIDERS: {
  id: AIAssistantProvider;
  label: string;
  base: string;
  model: string;
  hint: string;
}[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    base: "https://api.deepseek.com",
    model: "deepseek-chat",
    hint: "使用 DeepSeek 的 OpenAI 兼容接口，适合国内网络。",
  },
  {
    id: "anthropic",
    label: "Claude",
    base: "",
    model: "claude-sonnet-5-5",
    hint: "使用 Anthropic 官方接口；Base URL 留空即走官方地址。",
  },
  {
    id: "compatible",
    label: "自定义",
    base: "",
    model: "",
    hint: "任何兼容 OpenAI /chat/completions 协议的服务都可以接入。",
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
      return "请填写你自己的 API Key";
    }
    if (provider === "compatible" && (!baseUrl.trim() || !model.trim())) {
      return "自定义服务需要填写 Base URL 与模型名称";
    }
    if (!model.trim()) {
      return "请填写模型名称";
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
      const label = res.model || model.trim() || "默认模型";
      setTestState({
        ok: true,
        text: `连接成功 · ${label}${typeof res.latencyMs === "number" ? ` · ${res.latencyMs} ms` : ""}`,
      });
      toast("连接成功，可以保存了");
    } catch (err) {
      const message = err instanceof Error ? err.message : "连接失败";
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
      toast("连接正常，AI 配置已保存");
      setApiKey("");
      onSaved(res.settings);
    } catch (err) {
      const message = err instanceof Error ? err.message : "保存失败";
      setTestState({ ok: false, text: message });
      toast(message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function removeConfig() {
    const okToDelete = await confirm({
      title: "删除 AI 配置？",
      description: "保存的 API Key 将被移除，AI 助手会立即停用，聊天记录会保留。",
      confirmText: "删除配置",
      tone: "danger",
    });
    if (!okToDelete) return;
    setDeleting(true);
    try {
      await api.deleteAIAssistantSettings();
      toast("AI 配置已删除");
      onDeleted?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="label">模型服务</p>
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
              {item.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone">{preset.hint}</p>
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
          模型名称
        </label>
        <input
          id="ai-model"
          className="field"
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder={preset.model || "例如 gpt-4o-mini"}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <div>
        <label className="label" htmlFor="ai-api-key">
          你的 API Key
        </label>
        <input
          id="ai-api-key"
          type="password"
          className="field"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={
            settings?.configured
              ? `已保存 ${settings.keyHint || "密钥"}，留空则不修改`
              : "sk-…（平台不提供 Key）"
          }
          autoComplete="new-password"
          spellCheck={false}
        />
        <p className="mt-1.5 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-stone">
          <KeyRound size={12} className="mt-0.5 shrink-0" />
          平台不提供 API Key。密钥会以 AES-GCM 加密后保存在你的账号下，接口和页面都不会回显明文。
        </p>
      </div>

      <div className="rounded-xl bg-cream px-3 py-2.5 text-[10.5px] leading-relaxed text-stone">
        <p className="flex items-start gap-1.5">
          <ShieldCheck size={13} className="mt-0.5 shrink-0 text-ink-soft" />
          模型调用产生的费用由你的 Key 承担。请使用你自己的账号额度，不要在公共设备上保存密钥。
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
              删除配置
            </button>
          )}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="btn-outline btn-sm"
              disabled={saving || testing}
            >
              取消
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
            {testing ? "测试中…" : "测试连接"}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || testing || deleting}
            className="btn-primary btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {saving
              ? "测试并保存…"
              : settings?.configured
                ? "测试并保存"
                : "测试并启用"}
          </button>
        </div>
      </div>
    </div>
  );
}
