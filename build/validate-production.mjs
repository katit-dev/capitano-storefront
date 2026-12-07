import fs from "node:fs";

const values = Object.fromEntries(fs.readFileSync(new URL("../.env.production", import.meta.url), "utf8")
  .split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith("#")).map(line => {
    const match = line.match(/^(VITE_[A-Z0-9_]+)=(.*)$/);
    if (!match) throw new Error("Invalid public production configuration line");
    return [match[1], match[2].trim().replace(/^(["'])(.*)\1$/, "$2")];
  }));
const expected = {
  VITE_CMS_API_URL: "https://cmssv.picare.vn",
  VITE_CMS_SITE_CODE: "capitano",
  VITE_CMS_ADMIN_URL: "https://cms.picare.vn",
  VITE_SITE_ORIGIN: "https://pastadelcapitano.vn",
};
for (const [name, value] of Object.entries(expected)) {
  if ((process.env[name] ?? values[name]) !== value) throw new Error(`Invalid production value for ${name}`);
}
for (const name of new Set([...Object.keys(values), ...Object.keys(process.env)])) {
  if (/^VITE_.*(?:SECRET|PASSWORD|TOKEN|PRIVATE|API_KEY|ACCESS_KEY)/i.test(name)) throw new Error(`Server secret must not be exposed through ${name}`);
}
if ((process.env.VITE_LOCAL_FLASH_SALE ?? values.VITE_LOCAL_FLASH_SALE ?? "0") !== "0") throw new Error("Production cannot enable local Flash Sale demo");
console.log("Capitano production configuration validated.");
