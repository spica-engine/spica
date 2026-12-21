import {Button} from "@spica/ui-kit";
import {isRouteErrorResponse, useRouteError} from "react-router-dom";
import styles from "./ErrorPage.module.scss";

const describe = (error: unknown): {title: string; message: string} => {
  if (isRouteErrorResponse(error)) {
    return {
      title: error.status === 404 ? "Page not found" : `${error.status} ${error.statusText}`,
      message: typeof error.data === "string" ? error.data : ""
    };
  }
  if (error instanceof Error) return {title: "Something went wrong", message: error.message};
  return {title: "Something went wrong", message: ""};
};

const RouteError = () => {
  const error = useRouteError();
  const {title, message} = describe(error);

  return (
    <div className={`${styles.page} ${styles.fullScreen}`} role="alert">
      <div className={styles.title}>{title}</div>
      {message && <div className={styles.message}>{message}</div>}
      <div className={styles.actions}>
        <Button variant="outlined" color="default" onClick={() => window.location.assign(import.meta.env.BASE_URL || "/")}>
          Go to dashboard
        </Button>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    </div>
  );
};

export default RouteError;
