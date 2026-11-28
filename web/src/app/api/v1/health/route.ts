import { ok, publicRoute } from "@/lib/api/http";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";

export function GET(request: Request) {
  return publicRoute(request, async () =>
    ok({ ok: true, name: "loop", version: "0.1.0", walletPassesEnabled: isAppleWalletConfigured() }),
  );
}
