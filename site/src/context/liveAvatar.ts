import { createContext, type ReactNode } from "react";
import type { LiveData } from "@/adapters/liveBot";

export type LiveAvatarInfo = {
  data: LiveData | null;
  status: "loading" | "ready" | "error" | "missing";
  message: string;
  picker: ReactNode;
  embedded: boolean;
};

export const LiveAvatarInfoContext = createContext<LiveAvatarInfo | null>(null);
