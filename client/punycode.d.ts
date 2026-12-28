// Explicit subpath selects the npm implementation in both Node and the browser bundle.
declare module 'punycode/punycode.js' {
  import * as punycode from 'punycode'
  export default punycode
}
