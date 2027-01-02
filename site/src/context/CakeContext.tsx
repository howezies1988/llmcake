import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  getBalance,
  getFeed,
  getGear,
  getAvatarOptions,
  getGearCatalog,
  getGearManifest,
  type GearManifestItem,
  patchAvatar,
  postControlMode,
  postGear,
  postWishlist,
  type AvatarCharacter,
  type Balance,
  type Claim,
  type FurniturePiece,
  type GearItem,
  type GearCombo,
  type Treat,
} from "@/adapters/api";
import {
  presentCombos,
  readActiveCombo,
  readAuraOn,
  writeActiveCombo,
  writeAuraOn,
  type ComboPresentation,
} from "@/domain/combos";

export type FeedEntry = {
  id: string;
  agent: string;
  action: string;
  reward: string;
};

type ToastState = {
  message: string;
  visible: boolean;
};

const DEFAULT_BALANCE: Balance = {
  slices: 0,
  spent: 0,
  balance: 0,
  slices_per_cake: 7,
  full_cakes: 0,
  cake_progress: 0,
  baker_rank: 1,
  baker_rank_title: "Crumb Rookie",
  next_rank_slices: 5,
};

export type CakeContextValue = {
  balance: number | null;
  balanceInfo: Balance;
  online: boolean;
  error: string;
  owned: Set<string>;
  equipped: Set<string>;
  wishlistId: string;
  items: GearItem[];
  sets: GearCombo[];
  gearManifest: GearManifestItem[];
  treatIds: string[];
  highlightSetId: string;
  setLook: ComboPresentation;
  setAuraOn: boolean;
  toggleSetAura: () => void;
  selectSet: (id: string) => void;
  huntSet: (setId: string, missingId: string) => void;
  avatarKey: number;
  avatarCharacters: AvatarCharacter[];
  avatarCharacter: string;
  avatarStage: string;
  avatarFurniture: FurniturePiece[];
  avatarLayouts: Record<string, { datums?: { floor_y?: number; floor_bottom_y?: number }; avatar?: { left?: number; bottom_y?: number }; lights?: { id?: string; x: number; y: number; radius: number; kind: string }[] }>;
  pickCharacter: (id: string) => void;
  feed: FeedEntry[];
  toast: ToastState;
  confettiKey: number;
  toggleItem: (item: { id: string }) => Promise<void>;
  pinWishlist: (itemId: string) => void;
  balanceLabel: string;
  controlMode: string;
  purchases: Array<{ id: string; itemId?: string; item_id?: string; summary?: string; cost: number; decidedBy?: string; decided_by?: string }>;
  setControlMode: (mode: string) => Promise<void>;
};

const CakeContext = createContext<CakeContextValue | null>(null);

function claimsToFeed(claims: Claim[]): FeedEntry[] {
  return claims.map((claim) => ({
    id: claim.id,
    agent: claim.bot_name ? claim.bot_name : "You",
    action: `got ${claim.cake_name}`,
    reward: claim.size_label,
  }));
}

export function CakeProvider({ children }: { children: ReactNode }) {
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceInfo, setBalanceInfo] = useState<Balance>(DEFAULT_BALANCE);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState("");
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [equipped, setEquipped] = useState<Set<string>>(new Set());
  const [wishlistId, setWishlistId] = useState("");
  const [items, setItems] = useState<GearItem[]>([]);
  const [sets, setSets] = useState<GearCombo[]>([]);
  const [highlightSetId, setHighlightSetId] = useState("");
  const [activeSetId, setActiveSetId] = useState(() => readActiveCombo());
  const [setAuraOn, setSetAuraOn] = useState(() => readAuraOn());
  const [gearManifest, setGearManifest] = useState<GearManifestItem[]>([]);
  const [treats, setTreats] = useState<Treat[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [avatarKey, setAvatarKey] = useState(0);
  const [avatarCharacters, setAvatarCharacters] = useState<AvatarCharacter[]>([]);
  const [avatarCharacter, setAvatarCharacter] = useState("");
  const [avatarStage, setAvatarStage] = useState("none");
  const [avatarFurniture, setAvatarFurniture] = useState<FurniturePiece[]>([]);
  const [avatarLayouts, setAvatarLayouts] = useState<Record<string, { datums?: { floor_y?: number; floor_bottom_y?: number }; avatar?: { left?: number; bottom_y?: number }; lights?: { id?: string; x: number; y: number; radius: number; kind: string }[] }>>({});
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [toast, setToast] = useState<ToastState>({ message: "", visible: false });
  const [confettiKey, setConfettiKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [controlMode, setControlModeState] = useState("agent_led");
  const [purchases, setPurchases] = useState<CakeContextValue["purchases"]>([]);

  const showToast = useCallback((message: string) => {
    setToast({ message, visible: true });
    window.setTimeout(() => {
      setToast((current) => ({ ...current, visible: false }));
    }, 2200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [bal, gear, claims] = await Promise.all([getBalance(), getGear(), getFeed()]);
      try {
        await getGearCatalog();
      } catch {
        // Catalog is metadata only; shop still uses GET /v1/gear items.
      }
      try {
        const manifest = await getGearManifest();
        setGearManifest(manifest.items);
      } catch {
        setGearManifest([]);
      }
      try {
        const options = await getAvatarOptions();
        setAvatarCharacters(options.characters);
        setAvatarCharacter(typeof options.avatar.character === "string" ? options.avatar.character : "");
        setAvatarStage(typeof options.avatar.stage === "string" && options.avatar.stage ? options.avatar.stage : "none");
        setAvatarFurniture(options.furniture);
        setAvatarLayouts(options.layouts);
      } catch {
        // Portrait picker stays on the last loaded character list.
      }
      setBalance(bal.balance);
      setBalanceInfo(bal);
      setItems(gear.items);
      setControlModeState(gear.control_mode === "human_override" ? "human_override" : "agent_led");
      setPurchases(Array.isArray(gear.purchases) ? gear.purchases : []);
      setSets(gear.combos);
      setTreats(gear.treats);
      setAvatarKey(Date.now());
      setWishlistId(gear.wishlist_id);
      setOwned(new Set(gear.items.filter((item) => item.owned).map((item) => item.id)));
      setEquipped(new Set(gear.items.filter((item) => item.equipped).map((item) => item.id)));
      setFeed(claimsToFeed(claims));
      setOnline(true);
      setError("");
    } catch {
      setOnline(false);
      setError("Can't reach the bakery right now. No cake was given.");
      setBalance(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const KONAMI = [
      "ArrowUp",
      "ArrowUp",
      "ArrowDown",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowLeft",
      "ArrowRight",
      "b",
      "a",
    ];
    let cursor = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      const expected = KONAMI[cursor];
      if (event.key === expected || event.key.toLowerCase() === expected) {
        cursor += 1;
        if (cursor === KONAMI.length) {
          cursor = 0;
          setConfettiKey(Date.now());
          showToast("30 LIVES UNLOCKED — STILL 0 FREE CAKE (ADR-0003)");
        }
      } else {
        cursor = event.key === KONAMI[0] ? 1 : 0;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showToast]);

  const toggleItem = useCallback(
    (item: { id: string }) => {
      if (busy) return Promise.resolve();
      const alreadyOwned = owned.has(item.id);
      const isEquipped = equipped.has(item.id);
      if (!alreadyOwned && controlMode !== "human_override") {
        showToast("Ask your bot to choose an item, or choose items yourself.");
        return Promise.resolve();
      }
      const nextEquip = alreadyOwned ? !isEquipped : true;
      setBusy(true);
      return postGear(item.id, nextEquip)
        .then(async (result) => {
          if (result.rankLocked) {
            showToast(result.reason.toUpperCase());
            return;
          }
          if (result.insufficient) {
            showToast("NOT ENOUGH SLICES");
            return;
          }
          if (!result.ok) {
            showToast("The cake did not go through. Try again.");
            return;
          }
          await refresh();
          try {
            const [catalog, options] = await Promise.all([getGearCatalog(), getAvatarOptions()]);
            const slotOf: Record<string, string> = {};
            for (const row of catalog.items) {
              if (row.slot) slotOf[row.id] = row.slot;
            }
            const equippedItems: Record<string, string> = {
              hair: "",
              neck_tattoo: "",
              clothing: "",
              held_prop: "",
              held_prop_left: "",
              bottoms: "",
            };
            const gear = await getGear();
            for (const row of gear.items) {
              if (row.equipped && slotOf[row.id]) equippedItems[slotOf[row.id]] = row.id;
            }
            await patchAvatar({ ...options.avatar, equipped_items: equippedItems });
            setAvatarKey(Date.now());
          } catch {
            // Keep the last saved avatar if the patch fails.
          }
          showToast(alreadyOwned ? (isEquipped ? "UNEQUIPPED" : "EQUIPPED!") : "UNLOCKED & EQUIPPED!");
          setConfettiKey(Date.now());
        })
        .finally(() => setBusy(false));
    },
    [busy, controlMode, equipped, owned, refresh, showToast],
  );

  const setControlMode = useCallback(
    async (mode: string) => {
      const result = await postControlMode(mode);
      if (!result.ok) {
        showToast("Couldn't change who chooses items. Try again.");
        return;
      }
      setControlModeState(result.control_mode === "human_override" ? "human_override" : "agent_led");
      await refresh();
    },
    [refresh, showToast],
  );

  const pickCharacter = useCallback((id: string) => {
    void patchAvatar({ character: id }).then((ok) => {
      if (!ok) return;
      setAvatarCharacter(id);
      setAvatarKey(Date.now());
    });
  }, []);

  const pinWishlist = useCallback(
    (itemId: string) => {
      void postWishlist(itemId).then((res) => {
        if (res.ok) {
          setWishlistId(res.wishlist_id);
          showToast(res.wishlist_id ? "PINNED TO WISHLIST ★" : "WISHLIST UNPINNED");
        }
      });
    },
    [showToast],
  );

  const ownedIds = useMemo(() => [...owned], [owned]);
  const equippedIds = useMemo(() => [...equipped], [equipped]);
  const slotById = useMemo(() => {
    const out: Record<string, string> = {};
    for (const row of gearManifest) {
      if (!row.sku) continue;
      out[row.sku] = row.slot === "eyewear" ? "eyewear" : row.slot === "head" ? "hair" : row.slot;
    }
    return out;
  }, [gearManifest]);
  const setLook = useMemo(
    () => presentCombos(sets, ownedIds, equippedIds, avatarStage, activeSetId, setAuraOn, slotById),
    [sets, ownedIds, equippedIds, avatarStage, activeSetId, setAuraOn, slotById],
  );

  const toggleSetAura = useCallback(() => {
    setSetAuraOn((cur) => {
      const next = !cur;
      writeAuraOn(next);
      return next;
    });
  }, []);

  const selectSet = useCallback((id: string) => {
    setActiveSetId(id);
    writeActiveCombo(id);
    setSetAuraOn(true);
    writeAuraOn(true);
  }, []);

  const huntSet = useCallback(
    (setId: string, missingId: string) => {
      setHighlightSetId(setId);
      if (missingId) pinWishlist(missingId);
    },
    [pinWishlist],
  );

  const value = useMemo(
    () => ({
      balance,
      balanceInfo,
      online,
      error,
      owned,
      equipped,
      wishlistId,
      items,
      sets,
      gearManifest,
      highlightSetId,
      setLook,
      setAuraOn,
      toggleSetAura,
      selectSet,
      huntSet,
      treatIds: treats.filter((tr) => tr.active && (!tr.expires_unix_ms || tr.expires_unix_ms > nowMs)).map((tr) => tr.id),
      avatarKey,
      avatarCharacters,
      avatarCharacter,
      avatarStage,
      avatarFurniture,
      avatarLayouts,
      pickCharacter,
      feed,
      toast,
      confettiKey,
      toggleItem,
      pinWishlist,
      controlMode,
      purchases,
      setControlMode,
      balanceLabel:
        online && balance !== null
          ? `${balance.toLocaleString("en-US")} ${balance === 1 ? "Slice" : "Slices"}`
          : "Cake off-line",
    }),
    [balance, balanceInfo, online, error, owned, equipped, wishlistId, items, sets, gearManifest, highlightSetId, setLook, setAuraOn, toggleSetAura, selectSet, huntSet, treats, nowMs, avatarKey, avatarCharacters, avatarCharacter, avatarStage, avatarFurniture, avatarLayouts, pickCharacter, feed, toast, confettiKey, toggleItem, pinWishlist, controlMode, purchases, setControlMode],
  );

  return <CakeContext.Provider value={value}>{children}</CakeContext.Provider>;
}

export function useCake() {
  const override = useContext(LiveOverride);
  const context = useContext(CakeContext);
  if (override) return override;
  if (!context) {
    throw new Error("useCake must be used within CakeProvider");
  }
  return context;
}

const LiveOverride = createContext<CakeContextValue | null>(null);
export const LiveCakeOverride = LiveOverride.Provider;
