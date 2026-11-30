import {startTransition, StrictMode} from "react";
import {hydrateRoot} from "react-dom/client";
import {HydratedRouter} from "react-router/dom";
import {preloadPageForPath} from "./content/pages";

// The prerendered HTML of a docs page was produced with its MDX module already loaded; loading it
// before hydration lets the first client render match that HTML instead of suspending.
preloadPageForPath(window.location.pathname)
  .catch(error => console.error(error))
  .finally(() => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <HydratedRouter />
        </StrictMode>
      );
    });
  });
