import * as ReactDOM from "react-dom/client";
import AppRouter from "./router";
import "@spica/ui-kit/dist/index.css";
import "./styles.scss";
import {DrawerProvider} from "./contexts/DrawerContext";
import ErrorNotificationBridge from "./contexts/ErrorNotificationBridge";
import {Provider} from "react-redux";
import {store} from "./store";
import {DndProvider} from "react-dnd";
import {HTML5Backend} from "react-dnd-html5-backend";
import {NotificationProvider} from "@spica/ui-kit";
import {initTheme} from "./theme/themePreference";
import {registerSpicaIcons} from "./icons/spicaIcons";

// Before the first render, so no page (login included) flashes the wrong theme.
initTheme();
// Domain icons (bucket, function, webhook…) are registered on top of the ui-kit set.
registerSpicaIcons();

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);

root.render(
  <Provider store={store}>
    <NotificationProvider>
      <ErrorNotificationBridge />
      <DndProvider backend={HTML5Backend}>
        <DrawerProvider>
          <AppRouter />
        </DrawerProvider>
      </DndProvider>
    </NotificationProvider>
  </Provider>
);
