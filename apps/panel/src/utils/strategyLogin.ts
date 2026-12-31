const CHANNEL = "spica-strategy-login";
const TIMEOUT_MS = 2 * 60 * 1000;

export const STRATEGY_CALLBACK_PATH = "/passport/strategy-callback";

interface StrategyLoginResult {
  state: string;
  code?: string;
  error?: string;
}

// A BroadcastChannel stays within the panel's origin, unlike window.opener, and survives providers
// that cut the opener off.
export function publishStrategyResult(fragment: string): boolean {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  const state = params.get("state");
  if (!state) return false;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({
    state,
    code: params.get("code") ?? undefined,
    error: params.get("error") ?? undefined,
  } satisfies StrategyLoginResult);
  channel.close();
  return true;
}

export function waitForStrategyCode(state: string, timeoutMs = TIMEOUT_MS): Promise<string> {
  const channel = new BroadcastChannel(CHANNEL);
  let timer: ReturnType<typeof setTimeout>;
  return new Promise<string>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("The login took too long. Try again.")), timeoutMs);
    channel.onmessage = ({ data }: MessageEvent<StrategyLoginResult>) => {
      if (data.state !== state) return;
      if (data.code) resolve(data.code);
      else reject(new Error("The identity provider could not sign you in."));
    };
  }).finally(() => {
    clearTimeout(timer);
    channel.close();
  });
}
