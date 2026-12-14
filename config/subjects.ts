// Rules for turning typed text into an asset subject (subject picker, command palette).
// Uppercase letters/digits plus . - / up to 15 characters, e.g. BTC, BRK.B, ETH-USD.
export const ASSET_SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9.\-/]{0,14}$/;
