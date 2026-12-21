import {useEffect} from "react";
import {useNotification} from "@spica/ui-kit";
import {setErrorNotifier} from "../store/errorToast";

const ErrorNotificationBridge = () => {
  const [api, ContextHolder] = useNotification();

  useEffect(() => {
    setErrorNotifier(message =>
      api.error({message: "Request failed", description: message, key: `request-error:${message}`})
    );
    return () => setErrorNotifier(null);
  }, [api]);

  return <ContextHolder />;
};

export default ErrorNotificationBridge;
