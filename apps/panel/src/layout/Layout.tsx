import {useCallback, useEffect, useState} from "react";
import {Outlet, useNavigate} from "react-router-dom";
import SideBar from "../components/organisms/sidebar/SideBar";
import styles from "./Layout.module.scss";
import {Drawer} from "@spica/ui-kit";
import Topbar from "../components/atoms/topbar/Topbar";
import {useRequestTracker} from "../hooks/useRequestTracker";
import {useAuth} from "../contexts/AuthContext";
import {LOGIN_PATH} from "../utils/returnTo";

const Layout = () => {
  const navigate = useNavigate();
  const {token, user, logout} = useAuth();

  const [navigatorOpen, setNavigatorOpen] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const closeDrawer = () => setIsDrawerOpen(false);
  const openDrawer = () => setIsDrawerOpen(true);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 1280 && isDrawerOpen) {
        closeDrawer();
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isDrawerOpen]);

  useRequestTracker();

  const name = user?.identifier ?? "";
  const email = user?.identifier?.includes("@") ? user.identifier : "";

  const handleLogout = useCallback(() => {
    navigate(LOGIN_PATH);
    logout();
  }, [logout, navigate]);

  const handleSettings = useCallback(() => {
    navigate("/config/user");
  }, [navigate]);

  const handleProfile = useCallback(() => {
    navigate("/passport/profile");
  }, [navigate]);

  return (
    <div className={styles.layout}>
      <Drawer
        placement="left"
        showCloseButton={false}
        isOpen={isDrawerOpen}
        onClose={closeDrawer}
        size={260}
      >
        <SideBar onNavigatorToggle={setNavigatorOpen} inDrawer />
      </Drawer>

      <div
        className={`${styles.sidebar} ${
          navigatorOpen ? styles.navigatorOpen : styles.navigatorClosed
        }`}
      >
        <div className={styles.sidebar}>
          <SideBar onNavigatorToggle={setNavigatorOpen} />
        </div>
      </div>
      <div className={styles.main}>
        <div className={styles.toolbar}>
          <Topbar
            token={token ?? ""}
            name={name}
            email={email}
            onDrawerOpen={openDrawer}
            onProfile={handleProfile}
            onSettings={handleSettings}
            onLogout={handleLogout}
          />
        </div>
        <div className={styles.content}>
          <Outlet />
        </div>
      </div>
    </div>
  );
};

export default Layout;
