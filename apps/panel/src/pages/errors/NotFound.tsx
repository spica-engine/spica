import {Button} from "@spica/ui-kit";
import {useLocation, useNavigate} from "react-router-dom";
import styles from "./ErrorPage.module.scss";

const NotFound = () => {
  const navigate = useNavigate();
  const {pathname} = useLocation();

  return (
    <div className={styles.page}>
      <div className={styles.code}>404</div>
      <div className={styles.title}>Page not found</div>
      <div className={styles.message}>
        Nothing lives at <code>{pathname}</code>. It may have been moved or deleted.
      </div>
      <div className={styles.actions}>
        <Button variant="outlined" color="default" onClick={() => navigate(-1)}>
          Go back
        </Button>
        <Button onClick={() => navigate("/dashboard")}>Go to dashboard</Button>
      </div>
    </div>
  );
};

export default NotFound;
