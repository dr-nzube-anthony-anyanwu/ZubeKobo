// Android blocks plain http in an installed app. ZubeKobo talks to the laptop's own core through
// `adb reverse`, so this allows http to the device's loopback address only; everything else needs https.
const fs = require("node:fs");
const path = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>
`;

module.exports = function withLoopbackHttp(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    app.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return mod;
  });
  return withDangerousMod(config, ["android", (mod) => {
    const folder = path.join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "network_security_config.xml"), CONFIG);
    return mod;
  }]);
};
