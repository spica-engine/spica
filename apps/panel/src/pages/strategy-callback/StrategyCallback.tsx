import { useEffect } from "react";
import { publishStrategyResult } from "../../utils/strategyLogin";

const StrategyCallback = () => {
  useEffect(() => {
    const published = publishStrategyResult(window.location.hash);
    if (!published) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    window.close();
  }, []);

  return <main>You can close this window.</main>;
};

export default StrategyCallback;
