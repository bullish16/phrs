"use strict";
// ============================================
// FaroSwap Bot - Configuration
// Pharos Atlantic Testnet
// ============================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.DODO_POOL_ABI = exports.ERC20_ABI = exports.WPHRS_ABI = exports.SLIPPAGE = exports.LIQUIDITY_OPS_PER_PAIR = exports.SWAPS_PER_TOKEN = exports.SWAP_DELAY_MS = exports.SWAP_AMOUNT_PHRS = exports.DODO_GRAPHQL_API = exports.DODO_SWAP_API = exports.TOKEN_NAMES = exports.TOKEN_DECIMALS = exports.TOKENS = exports.EXPLORER_URL = exports.RPC_URL = exports.CHAIN_ID = void 0;
exports.CHAIN_ID = 688689;
exports.RPC_URL = "https://atlantic.dplabs-internal.com";
exports.EXPLORER_URL = "https://atlantic.pharosscan.xyz";
// Token addresses
exports.TOKENS = {
    PHRS_NATIVE: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
    WPHRS: "0x838800b758277CC111B2d48Ab01e5E164f8E9471",
    USDC: "0xE0BE08c77f415F577A1B3A9aD7a1Df1479564ec8",
    USDT: "0xE7E84B8B4f39C507499c40B4ac199B050e2882d5",
    WBTC: "0x0c64F03EEa5c30946D5c55B4b532D08ad74638a4",
    WETH: "0x7d211F77525ea39A0592794f793cC1036eEaccD5",
};
exports.TOKEN_DECIMALS = {
    [exports.TOKENS.PHRS_NATIVE]: 18,
    [exports.TOKENS.WPHRS]: 18,
    [exports.TOKENS.USDC]: 6,
    [exports.TOKENS.USDT]: 6,
    [exports.TOKENS.WBTC]: 18,
    [exports.TOKENS.WETH]: 18,
};
exports.TOKEN_NAMES = {
    [exports.TOKENS.PHRS_NATIVE]: "PHRS",
    [exports.TOKENS.WPHRS]: "WPHRS",
    [exports.TOKENS.USDC]: "USDC",
    [exports.TOKENS.USDT]: "USDT",
    [exports.TOKENS.WBTC]: "WBTC",
    [exports.TOKENS.WETH]: "WETH",
};
// DODO API
exports.DODO_SWAP_API = "https://api.dodoex.io/route-service/v2/backend/swap";
exports.DODO_GRAPHQL_API = "https://api.dodoex.io/graphql";
// Bot settings
exports.SWAP_AMOUNT_PHRS = "1"; // 1 PHRS per swap
exports.SWAP_DELAY_MS = 3000; // 3 second delay between transactions
exports.SWAPS_PER_TOKEN = 5; // 5 swaps per token pair
exports.LIQUIDITY_OPS_PER_PAIR = 5;
exports.SLIPPAGE = 1; // 1%
// ABIs
exports.WPHRS_ABI = [
    "function deposit() external payable",
    "function withdraw(uint256 amount) external",
    "function balanceOf(address owner) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function transfer(address to, uint256 amount) returns (bool)",
];
exports.ERC20_ABI = [
    "function balanceOf(address owner) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function transfer(address to, uint256 amount) returns (bool)",
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)",
];
exports.DODO_POOL_ABI = [
    "function buyShares(address to) external returns (uint256 shares, uint256 baseInput, uint256 quoteInput)",
    "function _BASE_TOKEN_() view returns (address)",
    "function _QUOTE_TOKEN_() view returns (address)",
    "function totalSupply() view returns (uint256)",
    "function balanceOf(address owner) view returns (uint256)",
];
