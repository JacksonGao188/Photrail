import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, X } from "lucide-react";
import { genderLabel, type Conversation } from "@photrail/shared";
import { Avatar } from "@/components/Avatar";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";
import * as api from "@/api";

interface NewChatDialogProps {
  open: boolean;
  onClose: () => void;
  onSelect: (conversation: Conversation) => void;
}

export function NewChatDialog({ open, onClose, onSelect }: NewChatDialogProps) {
  const { toast } = useToast();
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const users = useQuery({
    queryKey: ["chat", "users", query],
    queryFn: () => api.searchChatUsers(query.trim()),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setBusy("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  async function startChat(username: string) {
    if (busy) return;
    setBusy(username);
    try {
      const { conversation } = await api.openConversation(username);
      void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
      onSelect(conversation);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.chat.createConversationFailed"), "error");
      setBusy("");
    }
  }

  const items = users.data?.items ?? [];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/45 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-t-2xl border border-line bg-paper p-5 shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="kicker">{t("assistant.chat.newMessage")}</p>
            <h2 id="new-chat-title" className="display mt-1.5 text-lg font-medium">
              {t("assistant.chat.newMessage")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-stone transition hover:bg-cream hover:text-ink"
            aria-label={t("layout.close")}
          >
            <X size={17} />
          </button>
        </div>

        <label className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-cream px-3">
          <Search size={15} className="shrink-0 text-stone" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("assistant.chat.searchUsersPlaceholder")}
            className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-stone/70"
          />
        </label>

        <div className="mt-3 overflow-y-auto">
          {users.isLoading ? (
            <div className="flex items-center justify-center py-10 text-stone">
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : items.length === 0 ? (
            <p className="py-10 text-center text-xs text-stone">
              {query.trim()
                ? t("assistant.chat.noMatchingUsers")
                : t("assistant.chat.noTravelers")}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {items.map((user) => (
                <li key={user.id}>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => void startChat(user.username)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-cream disabled:opacity-60"
                  >
                    <Avatar name={user.displayName} src={user.avatarUrl} size="md" ring={false} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{user.displayName}</span>
                      <span className="block truncate text-[11px] text-stone">
                        @{user.username}
                        {user.homeCity ? ` · ${user.homeCity}` : ""}
                        {genderLabel(user.gender) ? ` · ${genderLabel(user.gender)}` : ""}
                      </span>
                    </span>
                    {busy === user.username && <Loader2 size={16} className="animate-spin text-ink-soft" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
