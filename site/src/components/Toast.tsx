import { useCake } from "@/context/CakeContext";

export function Toast() {
  const { toast } = useCake();
  if (!toast.visible) return null;

  return (
    <div
      role="status"
      className="animate-toast-in toy-card fixed bottom-6 left-1/2 z-[60] bg-candle px-5 py-3 font-display text-xl font-bold text-cocoa"
    >
      {toast.message}
    </div>
  );
}
