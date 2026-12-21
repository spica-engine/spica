import type { IconName } from "@spica/ui-kit";
import type {EngineFeature} from "../../utils/engineFeatures";

export type SideBarItem = {
  id: string;
  name: string;
  icon: IconName;
  position?: "bottom";
  route?: string;
  separator?: true;
  feature?: EngineFeature;
};

export const sideBarItems: SideBarItem[] = [
  { id: "dashboard",        name: "Dashboard",         icon: "dashboard"  },
  { id: "bucket",           name: "Bucket",            icon: "bucket"     },
  { id: "separator-1",      name: "",                  icon: "cog",       separator: true },
  { id: "function",         name: "Function",          icon: "function"   },
  { id: "accessManagement", name: "Access Management", icon: "identities" },
  { id: "config",           name: "Configuration",     icon: "cog"        },
  { id: "webhook",          name: "Webhook",           icon: "webhook"    },
  { id: "observability",    name: "Observability",     icon: "security",  feature: "profiler" },
  { id: "storage",          name: "Storage",           icon: "storage"    },
  {
    id: "home", name: "Home", icon: "home",
    position: "bottom", route: "/dashboard",
  },
]
