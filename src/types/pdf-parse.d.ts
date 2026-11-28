// The package entry runs a debug self-test when loaded outside a parent module;
// the library file itself is the same function without that side effect.
declare module "pdf-parse/lib/pdf-parse.js" {
  import parse from "pdf-parse";
  export default parse;
}
