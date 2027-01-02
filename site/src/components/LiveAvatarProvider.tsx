import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LiveCakeOverride, type CakeContextValue } from "@/context/CakeContext";
import { LiveAvatarInfoContext, type LiveAvatarInfo } from "@/context/liveAvatar";
import {
  loadBot, loadBotOptions, loadShowcase, MissingBot, ownerKey,
  saveCharacter, saveItem, saveWishlist, rankTitle,
  type BotOption, type LiveData,
} from "@/adapters/liveBot";
import { presentCombos, readActiveCombo, readAuraOn } from "@/domain/combos";
import { isStaticLive as isStaticSite } from "@/lib/utils";
import { portraitSrc } from "@/assets/gear/catalog";
import { LiveBotDropdown } from "@/components/LiveBotDropdown";
import { SELECTED_BOT_KEY, readHomeBotCandidates } from "../../../shared/homeBot.js";
import type { DropdownOption } from "../../../web/src/mountBotDropdown.js";

export type LiveAvatarProps = {
  controlled?: boolean;
  botId?: string;
  embedded?: boolean;
  refreshKey?: number | string;
  botOptions?: DropdownOption[];
  onSelectBot?: (id: string) => void;
  onChanged?: () => void;
  children: ReactNode;
};

function initialCandidates(): string[] {
  const params = new URLSearchParams(window.location.search);
  const explicit = (params.get("bot_id") || params.get("bot") || "").trim();
  const stored = readHomeBotCandidates();
  return [...new Set([...(explicit && explicit !== "default" ? [explicit] : []), ...stored])];
}

export function LiveAvatarProvider(props: LiveAvatarProps) {
  const [candidates, setCandidates] = useState<string[]>(() =>
    props.controlled ? [(props.botId || "")] : initialCandidates(),
  );
  const [data, setData] = useState<LiveData | null>(null);
  const [status, setStatus] = useState<LiveAvatarInfo["status"]>("loading");
  const [message, setMessage] = useState("");
  const [bots, setBots] = useState<BotOption[]>([]);
  const [aura, setAura] = useState(() => readAuraOn());
  const [wishlist, setWishlist] = useState("");
  const sequence = useRef(0);
  const dataRef = useRef<LiveData | null>(null);
  dataRef.current = data;
  const busy = useRef(false);
  const previousRefresh = useRef(props.refreshKey);

  const controlledId = props.botId || "";
  useEffect(() => {
    if (!props.controlled) return;
    setCandidates((current) => current.length === 1 && current[0] === controlledId ? current : [controlledId]);
  }, [props.controlled, controlledId]);

  useEffect(() => {
    if (props.controlled) return;
    const changed = (event: StorageEvent) => {
      if (event.key === SELECTED_BOT_KEY || event.key === "llmcake.registryState.v1" || event.key === null) {
        setCandidates(readHomeBotCandidates());
      }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [props.controlled]);

  useEffect(() => {
    if (props.botOptions) return;
    let alive = true;
    void loadBotOptions().then((rows) => { if (alive) setBots(rows); });
    return () => { alive = false; };
  }, [props.botOptions]);

  const key = candidates.join("\u0000");
  const controlled = Boolean(props.controlled);

  const load = useCallback(async (reset = false) => {
    const seq = ++sequence.current;
    if (reset) {
      setData(null);
      setStatus("loading");
      setMessage("");
      setWishlist("");
    }
    try {
      const ids = key ? key.split("\u0000").filter((id) => controlled ? true : Boolean(id)) : [];
      let next: LiveData | null = null;
      for (const id of ids) {
        if (!id || (isStaticSite && id === "default")) break;
        try {
          next = await loadBot(id);
          break;
        } catch (error) {
          if (error instanceof MissingBot && !controlled && ids.indexOf(id) < ids.length - 1) continue;
          throw error;
        }
      }
      if (!next) next = await loadShowcase();
      if (seq !== sequence.current) return;
      const result = next;
      setData((current) => JSON.stringify(current) === JSON.stringify(result) ? current : result);
      setStatus("ready");
    } catch (error) {
      if (seq !== sequence.current) return;
      if (error instanceof MissingBot) {
        setData(null);
        setStatus("missing");
      } else if (reset || !dataRef.current) {
        setData(null);
        setStatus("error");
      }
    }
  }, [key, controlled]);

  useEffect(() => {
    void load(true);
    const timer = window.setInterval(() => {
      if (!document.hidden && !busy.current && dataRef.current && !dataRef.current.showcase) void load(false);
    }, 5000);
    return () => {
      sequence.current += 1;
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (previousRefresh.current === props.refreshKey) return;
    previousRefresh.current = props.refreshKey;
    if (!busy.current && dataRef.current && !dataRef.current.showcase) void load(false);
  }, [props.refreshKey, load]);

  const onSelect = props.onSelectBot;
  const select = useCallback((id: string) => {
    try {
      window.localStorage.setItem(SELECTED_BOT_KEY, id || ":showcase:");
    } catch {
      // Selection still works for this page view.
    }
    if (controlled) {
      onSelect?.(id);
      return;
    }
    setCandidates(id ? [id] : []);
  }, [controlled, onSelect]);

  const changed = props.onChanged;
  const mutate = useCallback((action: (current: LiveData) => Promise<void>) => {
    const current = dataRef.current;
    if (!current) return Promise.resolve();
    if (current.showcase) {
      setMessage("Choose a bot, or connect your bot, to save an avatar and items.");
      return Promise.resolve();
    }
    if (busy.current) return Promise.resolve();
    busy.current = true;
    setMessage("");
    return action(current)
      .then(async () => {
        await load(false);
        changed?.();
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "No changes were saved.");
      })
      .finally(() => { busy.current = false; });
  }, [load, changed]);

  const options = useMemo<DropdownOption[]>(() => {
    const list: BotOption[] = [...bots];
    if (data && !data.showcase) {
      const current: BotOption = {
        id: data.botId, name: data.name, character: data.character,
        balance: data.balance.balance,
        total: isStaticSite ? data.balance.slices : data.balance.slices + data.balance.spent,
        position: bots.find((b) => b.id === data.botId)?.position ?? null,
      };
      const index = list.findIndex((b) => b.id === data.botId);
      if (index >= 0) list[index] = { ...list[index], ...current, image: list[index].image };
      else list.unshift(current);
    }
    const names = new Map<string, number>();
    for (const b of list) names.set(b.name, (names.get(b.name) || 0) + 1);
    const rows: DropdownOption[] = props.botOptions ? [...props.botOptions] : list.map((b) => {
      const name = (names.get(b.name) || 0) > 1 ? b.name + " (" + b.id + ")" : b.name;
      const details: string[] = [];
      if (b.total !== null) details.push(rankTitle(b.total));
      details.push(b.balance === null ? "slices unavailable" : b.balance + (b.balance === 1 ? " slice" : " slices"));
      if (isStaticSite) details.push(b.position ? "#" + b.position + " on leaderboard" : "Not on leaderboard");
      return {
        value: b.id,
        label: [name, ...details].join(" · "),
        title: name,
        details: details.join(" · "),
        image: b.character ? (isStaticSite ? portraitSrc(b.character, 0) : (b.image || portraitSrc(b.character, 0))) : "",
      };
    });
    if (!controlled || isStaticSite) {
      return [
        ...rows,
        {
          value: "", label: "Bakery Rabbit · Default kitchen showcase",
          title: "Bakery Rabbit", details: "Default kitchen showcase", image: portraitSrc("cool-bunny", 0),
        },
      ];
    }
    return rows;
  }, [bots, data, controlled, props.botOptions]);

  const selected = controlled ? controlledId : (data ? data.botId : (candidates[0] || ""));
  const picker = props.embedded ? null : (
    <div className="mb-3 flex flex-col gap-1 text-sm font-bold">
      <span>Bot</span>
      <LiveBotDropdown
        value={isStaticSite && selected === "default" ? "" : selected}
        options={options}
        placeholder="Choose a bot"
        onChange={select}
      />
    </div>
  );

  const cake = useMemo<CakeContextValue>(() => {
    const d = data;
    const items = d?.items || [];
    const owned = new Set(items.filter((it) => it.owned).map((it) => it.id));
    const equipped = new Set(items.filter((it) => it.equipped).map((it) => it.id));
    const slotById: Record<string, string> = {};
    for (const row of d?.manifest || []) {
      slotById[row.sku] = row.slot === "head" ? "hair" : row.slot;
    }
    const setLook = d && !d.showcase
      ? presentCombos(d.combos, [...owned], [...equipped], d.stage, readActiveCombo(), aura, slotById)
      : { completedCombos: [], activeCombo: "", badge: "", activeAura: "", activeFx: "", activeShape: "", roomVibe: "" };
    const balanceInfo = d?.balance || {
      slices: 0, spent: 0, balance: 0, slices_per_cake: 7, full_cakes: 0,
      cake_progress: 0, baker_rank: 1, baker_rank_title: "Crumb Rookie", next_rank_slices: 5,
    };
    return {
      balance: d ? balanceInfo.balance : null,
      balanceInfo,
      online: Boolean(d),
      error: "",
      owned,
      equipped,
      wishlistId: wishlist || d?.wishlistId || "",
      items,
      sets: d?.combos || [],
      gearManifest: d?.manifest || [],
      treatIds: [],
      highlightSetId: "",
      setLook,
      setAuraOn: aura,
      toggleSetAura: () => setAura((v) => !v),
      selectSet: () => {},
      huntSet: () => {},
      avatarKey: 0,
      avatarCharacters: d?.characters || [],
      avatarCharacter: d?.character || "",
      avatarStage: d?.stage || "none",
      avatarFurniture: d?.furniture || [],
      avatarLayouts: d?.layouts || {},
      pickCharacter: (id) => { void mutate((current) => saveCharacter(current, id)); },
      feed: [],
      toast: { message: "", visible: false },
      confettiKey: 0,
      toggleItem: (item) => mutate((current) => {
        const found = current.items.find((it) => it.id === item.id);
        return saveItem(current, item.id, !found?.equipped);
      }),
      pinWishlist: (id) => {
        setWishlist(id);
        const current = dataRef.current;
        if (current && !current.showcase && !isStaticSite && (id || current.wishlistId)) {
          void saveWishlist(current, id).catch(() => {});
        }
      },
      balanceLabel: "",
      controlMode: d && (isStaticSite ? ownerKey(d.botId) : true) ? "human_override" : "agent_led",
      purchases: d?.purchases || [],
      setControlMode: () => Promise.resolve(),
    };
  }, [data, aura, wishlist, mutate]);

  return (
    <LiveCakeOverride value={cake}>
      <LiveAvatarInfoContext.Provider value={{ data, status, message, picker, embedded: Boolean(props.embedded) }}>
        {props.children}
      </LiveAvatarInfoContext.Provider>
    </LiveCakeOverride>
  );
}
