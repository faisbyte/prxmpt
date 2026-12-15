import { realContext } from "./context";
import { main } from "./main";

void main(process.argv.slice(2), realContext()).then((code) =>
  process.exit(code),
);
