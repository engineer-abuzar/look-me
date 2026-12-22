import { config } from "dotenv";
import { fileURLToPath } from "node:url";

const path = fileURLToPath(new URL("../.env", import.meta.url));
const result = config({ path });

console.log("Loading env from:", path, result.error?.message ?? "OK");