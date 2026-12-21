import {memo, type CSSProperties, type ReactNode, type SVGProps} from "react";
import {registerIcons} from "@spica/ui-kit";
import WebhookIcon from "@mui/icons-material/Webhook";
import LocalGroceryStoreIcon from "@mui/icons-material/LocalGroceryStore";

/**
 * Spica-specific icons. The ui-kit is a general library, so domain icons live here and are
 * registered by name at start-up (see main.tsx); <Icon name="bucket" /> then works as before.
 */

type SvgIconProps = {className?: string; style?: CSSProperties} & Omit<SVGProps<SVGSVGElement>, "ref">;

const createSvgIcon = (children: ReactNode) =>
  memo(({className, style, ...rest}: SvgIconProps) => (
    <svg
      {...rest}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
    >
      {children}
    </svg>
  ));

const BucketIcon = createSvgIcon(
  <>
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5" />
    <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3" />
  </>
);

const FunctionIcon = createSvgIcon(
  <>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </>
);

const IdentitiesIcon = createSvgIcon(
  <>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87m-4-12a4 4 0 0 1 0 7.75" />
  </>
);

export const SPICA_ICONS = {
  bucket: BucketIcon,
  function: FunctionIcon,
  identities: IdentitiesIcon,
  webhook: WebhookIcon,
  assetstore: LocalGroceryStoreIcon
};

export const registerSpicaIcons = () => registerIcons(SPICA_ICONS);
