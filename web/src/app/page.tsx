import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "../ui/client.tsx";

// The prompts are shared with the iOS and Android apps, and read here when the site is built.
const shared = (file: string) => readFileSync(join(process.cwd(), "../shared", file), "utf8");

export default function Page() {
  return <Client tpl={shared("prompt.txt")} messageTpl={shared("message-prompt.txt")} />;
}
