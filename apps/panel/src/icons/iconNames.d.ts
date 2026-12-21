// Makes the panel's registered icon names valid `IconName`s (see icons/spicaIcons.tsx).
import "@spica/ui-kit/dist/utils/iconList";

declare module "@spica/ui-kit/dist/utils/iconList" {
  interface CustomIconRegistry {
    bucket: true;
    function: true;
    identities: true;
    webhook: true;
    assetstore: true;
  }
}
