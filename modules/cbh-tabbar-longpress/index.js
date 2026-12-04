import { requireOptionalNativeModule } from "expo-modules-core";

// Returns null on binaries built before this local Expo module existed so OTA
// updates remain 100% compatible with older builds.
export default requireOptionalNativeModule("CbhTabBarLongPress");
