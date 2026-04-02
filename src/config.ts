// ============================================
// FaroSwap Bot - Configuration
// Pharos Atlantic Testnet
// ============================================

export const CHAIN_ID = 688689;
export const RPC_URL = "https://atlantic.dplabs-internal.com";
export const EXPLORER_URL = "https://atlantic.pharosscan.xyz";

// Token addresses
export const TOKENS = {
  PHRS_NATIVE: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
  WPHRS: "0x838800b758277CC111B2d48Ab01e5E164f8E9471",
  USDC: "0xE0BE08c77f415F577A1B3A9aD7a1Df1479564ec8",
  USDT: "0xE7E84B8B4f39C507499c40B4ac199B050e2882d5",
  WBTC: "0x0c64F03EEa5c30946D5c55B4b532D08ad74638a4",
  WETH: "0x7d211F77525ea39A0592794f793cC1036eEaccD5",
} as const;

export const TOKEN_DECIMALS: Record<string, number> = {
  [TOKENS.PHRS_NATIVE]: 18,
  [TOKENS.WPHRS]: 18,
  [TOKENS.USDC]: 6,
  [TOKENS.USDT]: 6,
  [TOKENS.WBTC]: 18,
  [TOKENS.WETH]: 18,
};

export const TOKEN_NAMES: Record<string, string> = {
  [TOKENS.PHRS_NATIVE]: "PHRS",
  [TOKENS.WPHRS]: "WPHRS",
  [TOKENS.USDC]: "USDC",
  [TOKENS.USDT]: "USDT",
  [TOKENS.WBTC]: "WBTC",
  [TOKENS.WETH]: "WETH",
};

// DODO API
export const DODO_SWAP_API = "https://api.dodoex.io/route-service/v2/backend/swap";
export const DODO_GRAPHQL_API = "https://api.dodoex.io/graphql";

// Bot settings
export const SWAP_AMOUNT_PHRS = "1"; // 1 PHRS per swap
export const SWAP_DELAY_MS = 3000;   // 3 second delay between transactions
export const SWAPS_PER_TOKEN = 5;    // 5 swaps per token pair
export const LIQUIDITY_OPS_PER_PAIR = 5;
export const SLIPPAGE = 1; // 1%

// ABIs
export const WPHRS_ABI = [
  "function deposit() external payable",
  "function withdraw(uint256 amount) external",
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
];

export const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

export const DODO_POOL_ABI = [
  "function buyShares(address to) external returns (uint256 shares, uint256 baseInput, uint256 quoteInput)",
  "function _BASE_TOKEN_() view returns (address)",
  "function _QUOTE_TOKEN_() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
];
