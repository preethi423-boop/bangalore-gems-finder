import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.godinexus.nammaspot",
  appName: "Namma Spot",
  webDir: "dist",
  server: {
    // The app shell is server-rendered, so the Android wrapper loads the hosted site.
    url: "https://godinexus.com",
    androidScheme: "https",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;