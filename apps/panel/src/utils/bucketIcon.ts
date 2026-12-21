import {isIconName, type IconName} from "@spica/ui-kit";

/**
 * Buckets store an icon id chosen in older panels (Material names such as
 * "view_stream"). Fall back to the generic bucket icon instead of the kit's "?"
 * placeholder when the stored name is not one the kit can draw.
 */
export const bucketIcon = (icon: unknown): IconName => (isIconName(icon) ? icon : "bucket");
