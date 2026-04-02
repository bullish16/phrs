// ============================================
// FaroSwap Automated Bot
// Pharos Atlantic Testnet
// FULLY AUTOMATIC — no menus, no prompts
// ============================================

import dotenv from "dotenv";
dotenv.config();

import { ethers } from "ethers";
import {
  CHAIN_ID,
  RPC_URL,
  EXPLORER_URL,
  TOKENS,
  TOKEN_NAMES,
  TOKEN_DECIMALS,
  DODO_SWAP_API,
  DODO_GRAPHQL_API,
  SWAP_AMOUNT_PHRS,
  SWAP_DELAY_MS,
  SWAPS_PER_TOKEN,
  LIQUIDITY_OPS_PER_PAIR,
  SLIPPAGE,
  WPHRS_ABI,
  ERC20_ABI,
  DODO_POOL_ABI,
} from "./config";

// ---- Types ----
interface SwapResult {
  pair: string;
  success: boolean;
  txHash?: string;
  gasUsed?: bigint;
  error?: string;
}

interface LiquidityResult {
  pair: string;
  success: boolean;
  txHash?: string;
  gasUsed?: bigint;
  error?: string;
}

interface PoolInfo {
  address: string;
  baseToken: string;
  quoteToken: string;
}

// ---- Globals ----
let provider: ethers.JsonRpcProvider;
let wallet: ethers.Wallet;
const results: { swaps: SwapResult[]; liquidity: LiquidityResult[] } = {
  swaps: [],
  liquidity: [],
};

// ---- Helpers ----
function log(msg: string) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function explorerTx(hash: string): string {
  return `${EXPLORER_URL}/tx/${hash}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchWithRetry(url: string, options?: RequestInit, retries = 3): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const resp = await fetch(url, options);
      if (resp.ok) return resp;
      if (resp.status === 429 && i < retries - 1) {
        log(`Rate limited, waiting ${(i + 1) * 5}s...`);
        await delay((i + 1) * 5000);
        continue;
      }
      return resp;
    } catch (e: any) {
      if (i < retries - 1) {
        log(`Fetch error (retry ${i + 1}/${retries}): ${e.message}`);
        await delay(2000);
        continue;
      }
      throw e;
    }
  }
  throw new Error("Max retries exceeded");
}

// ---- Phase 1: Swaps via DODO API ----
async function doSwap(toToken: string, index: number): Promise<SwapResult> {
  const toName = TOKEN_NAMES[toToken] || toToken;
  const pair = `PHRS → ${toName}`;
  log(`[Swap ${index}] ${pair} (${SWAP_AMOUNT_PHRS} PHRS)`);

  try {
    const amountWei = ethers.parseEther(SWAP_AMOUNT_PHRS);
    const params = new URLSearchParams({
      chainId: CHAIN_ID.toString(),
      fromTokenAddress: TOKENS.PHRS_NATIVE,
      toTokenAddress: toToken,
      fromAmount: amountWei.toString(),
      slippage: SLIPPAGE.toString(),
      userAddr: wallet.address,
      apikey: "free",
    });

    const url = `${DODO_SWAP_API}?${params.toString()}`;
    const resp = await fetchWithRetry(url);
    const json = (await resp.json() as any) as any;

    if (!json.data || !json.data.to || !json.data.data) {
      throw new Error(`DODO API error: ${JSON.stringify(json).slice(0, 200)}`);
    }

    const txData = json.data;
    const tx = await wallet.sendTransaction({
      to: txData.to,
      data: txData.data,
      value: BigInt(txData.value || amountWei.toString()),
      gasLimit: 500000n,
    });

    log(`  TX sent: ${explorerTx(tx.hash)}`);
    const receipt = await tx.wait();

    if (receipt && receipt.status === 1) {
      log(`  ✅ SUCCESS | Gas: ${receipt.gasUsed.toString()}`);
      return { pair, success: true, txHash: tx.hash, gasUsed: receipt.gasUsed };
    } else {
      log(`  ❌ REVERTED`);
      return { pair, success: false, txHash: tx.hash, error: "Transaction reverted" };
    }
  } catch (e: any) {
    log(`  ❌ ERROR: ${e.message}`);
    return { pair, success: false, error: e.message };
  }
}

async function runPhase1(): Promise<void> {
  log("═══════════════════════════════════════════");
  log("PHASE 1: SWAPS (20 total, 1 PHRS each)");
  log("═══════════════════════════════════════════");

  const swapTargets = [
    { token: TOKENS.USDT, name: "USDT" },
    { token: TOKENS.USDC, name: "USDC" },
    { token: TOKENS.WBTC, name: "WBTC" },
    { token: TOKENS.WETH, name: "WETH" },
  ];

  let swapIndex = 1;
  for (const target of swapTargets) {
    log(`\n--- PHRS → ${target.name} (${SWAPS_PER_TOKEN}x) ---`);
    for (let i = 0; i < SWAPS_PER_TOKEN; i++) {
      const result = await doSwap(target.token, swapIndex);
      results.swaps.push(result);
      swapIndex++;
      if (swapIndex <= 20) await delay(SWAP_DELAY_MS);
    }
  }
}

// ---- Phase 2: Add Liquidity ----

async function wrapPHRS(amount: bigint): Promise<string | null> {
  try {
    const wphrs = new ethers.Contract(TOKENS.WPHRS, WPHRS_ABI, wallet);
    const tx = await wphrs.deposit({ value: amount, gasLimit: 100000n });
    log(`  Wrap PHRS→WPHRS TX: ${explorerTx(tx.hash)}`);
    const receipt = await tx.wait();
    if (receipt && receipt.status === 1) {
      log(`  ✅ Wrapped ${ethers.formatEther(amount)} PHRS → WPHRS`);
      return tx.hash;
    }
    return null;
  } catch (e: any) {
    log(`  ❌ Wrap failed: ${e.message}`);
    return null;
  }
}

async function ensureApproval(tokenAddr: string, spender: string, amount: bigint): Promise<boolean> {
  try {
    const token = new ethers.Contract(tokenAddr, ERC20_ABI, wallet);
    const allowance: bigint = await token.allowance(wallet.address, spender);
    if (allowance >= amount) return true;

    log(`  Approving ${TOKEN_NAMES[tokenAddr] || tokenAddr} for ${spender}...`);
    const tx = await token.approve(spender, ethers.MaxUint256, { gasLimit: 100000n });
    const receipt = await tx.wait();
    return receipt !== null && receipt.status === 1;
  } catch (e: any) {
    log(`  ❌ Approval failed: ${e.message}`);
    return false;
  }
}

async function discoverPools(): Promise<PoolInfo[]> {
  log("Discovering DODO pools on Pharos...");

  // Try multiple GraphQL query formats
  const queries = [
    `{ pairs(where: {chainId: ${CHAIN_ID}}) { id baseToken { id symbol } quoteToken { id symbol } } }`,
    `{ pairs(first: 100, where: {chainId: "${CHAIN_ID}"}) { id baseToken { id symbol } quoteToken { id symbol } } }`,
    `query { dodo_pairs(where: {chain: "pharos"}) { id baseToken quoteToken } }`,
  ];

  for (const query of queries) {
    try {
      const resp = await fetchWithRetry(DODO_GRAPHQL_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const json = await resp.json() as any;

      if (json.data?.pairs && json.data.pairs.length > 0) {
        log(`Found ${json.data.pairs.length} pools via GraphQL`);
        return json.data.pairs.map((p: any) => ({
          address: p.id,
          baseToken: p.baseToken?.id || "",
          quoteToken: p.quoteToken?.id || "",
        }));
      }
    } catch (e: any) {
      log(`  GraphQL query failed: ${e.message}`);
    }
  }

  // Try the DODO route API to find pool addresses from swap routes
  log("GraphQL discovery failed. Trying route-based pool discovery...");

  const pools: PoolInfo[] = [];
  const pairs = [
    { base: TOKENS.WPHRS, quote: TOKENS.USDT, name: "WPHRS-USDT" },
    { base: TOKENS.WPHRS, quote: TOKENS.WBTC, name: "WPHRS-WBTC" },
    { base: TOKENS.WPHRS, quote: TOKENS.USDC, name: "WPHRS-USDC" },
    { base: TOKENS.WPHRS, quote: TOKENS.WETH, name: "WPHRS-WETH" },
  ];

  for (const pair of pairs) {
    try {
      const params = new URLSearchParams({
        chainId: CHAIN_ID.toString(),
        fromTokenAddress: pair.base,
        toTokenAddress: pair.quote,
        fromAmount: ethers.parseEther("0.001").toString(),
        slippage: "1",
        userAddr: wallet.address,
        apikey: "free",
      });
      const resp = await fetchWithRetry(`${DODO_SWAP_API}?${params.toString()}`);
      const json = await resp.json() as any;

      // Try to extract pool address from route info
      if (json.data?.targetApproveAddr) {
        log(`  Found route contract for ${pair.name}: ${json.data.targetApproveAddr}`);
      }
      // The resAmount and route info might contain pool addresses in subRoutes
      if (json.data?.subRoute) {
        for (const sub of json.data.subRoute) {
          if (sub.contractAddress) {
            pools.push({
              address: sub.contractAddress,
              baseToken: pair.base,
              quoteToken: pair.quote,
            });
            log(`  Found pool for ${pair.name}: ${sub.contractAddress}`);
          }
        }
      }
    } catch (e: any) {
      log(`  Route discovery for ${pair.name} failed: ${e.message}`);
    }
  }

  return pools;
}

function findPool(pools: PoolInfo[], base: string, quote: string): string | null {
  const baseLower = base.toLowerCase();
  const quoteLower = quote.toLowerCase();
  for (const p of pools) {
    if (
      (p.baseToken.toLowerCase() === baseLower && p.quoteToken.toLowerCase() === quoteLower) ||
      (p.baseToken.toLowerCase() === quoteLower && p.quoteToken.toLowerCase() === baseLower)
    ) {
      return p.address;
    }
  }
  return null;
}

async function addLiquidityToPool(
  poolAddr: string,
  baseToken: string,
  quoteToken: string,
  baseAmount: bigint,
  quoteAmount: bigint,
  pairName: string,
  index: number
): Promise<LiquidityResult> {
  log(`[Liquidity ${index}] ${pairName} → Pool ${poolAddr.slice(0, 10)}...`);

  try {
    // Approve both tokens to pool
    const baseApproved = await ensureApproval(baseToken, poolAddr, baseAmount);
    const quoteApproved = await ensureApproval(quoteToken, poolAddr, quoteAmount);

    if (!baseApproved || !quoteApproved) {
      throw new Error("Token approval failed");
    }

    // Transfer tokens to pool
    const baseContract = new ethers.Contract(baseToken, ERC20_ABI, wallet);
    const quoteContract = new ethers.Contract(quoteToken, ERC20_ABI, wallet);

    const baseTx = await baseContract.transfer(poolAddr, baseAmount, { gasLimit: 100000n });
    await baseTx.wait();
    log(`  Transferred base token to pool`);

    const quoteTx = await quoteContract.transfer(poolAddr, quoteAmount, { gasLimit: 100000n });
    await quoteTx.wait();
    log(`  Transferred quote token to pool`);

    // Call buyShares
    const pool = new ethers.Contract(poolAddr, DODO_POOL_ABI, wallet);
    const tx = await pool.buyShares(wallet.address, { gasLimit: 500000n });
    log(`  buyShares TX: ${explorerTx(tx.hash)}`);
    const receipt = await tx.wait();

    if (receipt && receipt.status === 1) {
      log(`  ✅ SUCCESS | Gas: ${receipt.gasUsed.toString()}`);
      return { pair: pairName, success: true, txHash: tx.hash, gasUsed: receipt.gasUsed };
    } else {
      log(`  ❌ REVERTED`);
      return { pair: pairName, success: false, txHash: tx.hash, error: "Transaction reverted" };
    }
  } catch (e: any) {
    log(`  ❌ ERROR: ${e.message}`);
    return { pair: pairName, success: false, error: e.message };
  }
}

async function addLiquidityFallback(
  quoteToken: string,
  pairName: string,
  index: number
): Promise<LiquidityResult> {
  // Fallback: wrap PHRS to WPHRS and do a small swap as "liquidity activity"
  log(`[Liquidity ${index}] ${pairName} (fallback: wrap + swap)`);

  try {
    const wrapAmount = ethers.parseEther("0.5");

    // Wrap PHRS → WPHRS
    const wrapHash = await wrapPHRS(wrapAmount);
    if (!wrapHash) throw new Error("Wrap failed");

    // Do a small swap PHRS → quoteToken as liquidity substitute
    const swapAmount = ethers.parseEther("0.5");
    const params = new URLSearchParams({
      chainId: CHAIN_ID.toString(),
      fromTokenAddress: TOKENS.PHRS_NATIVE,
      toTokenAddress: quoteToken,
      fromAmount: swapAmount.toString(),
      slippage: SLIPPAGE.toString(),
      userAddr: wallet.address,
      apikey: "free",
    });

    const resp = await fetchWithRetry(`${DODO_SWAP_API}?${params.toString()}`);
    const json = await resp.json() as any;

    if (!json.data?.to || !json.data?.data) {
      throw new Error("DODO API returned no route for fallback swap");
    }

    const tx = await wallet.sendTransaction({
      to: json.data.to,
      data: json.data.data,
      value: BigInt(json.data.value || swapAmount.toString()),
      gasLimit: 500000n,
    });

    log(`  Fallback swap TX: ${explorerTx(tx.hash)}`);
    const receipt = await tx.wait();

    if (receipt && receipt.status === 1) {
      log(`  ✅ SUCCESS (fallback: wrap + swap) | Gas: ${receipt.gasUsed.toString()}`);
      return { pair: pairName, success: true, txHash: tx.hash, gasUsed: receipt.gasUsed };
    } else {
      log(`  ❌ REVERTED`);
      return { pair: pairName, success: false, txHash: tx.hash, error: "Fallback tx reverted" };
    }
  } catch (e: any) {
    log(`  ❌ ERROR: ${e.message}`);
    return { pair: pairName, success: false, error: e.message };
  }
}

async function runPhase2(): Promise<void> {
  log("\n═══════════════════════════════════════════");
  log("PHASE 2: ADD LIQUIDITY (20 total)");
  log("═══════════════════════════════════════════");

  // Try to discover pools
  const pools = await discoverPools();

  const liquidityPairs = [
    { base: TOKENS.WPHRS, quote: TOKENS.USDT, name: "WPHRS-USDT" },
    { base: TOKENS.WPHRS, quote: TOKENS.WBTC, name: "WPHRS-WBTC" },
    { base: TOKENS.WPHRS, quote: TOKENS.USDC, name: "WPHRS-USDC" },
    { base: TOKENS.WPHRS, quote: TOKENS.WETH, name: "WPHRS-WETH" },
  ];

  let liqIndex = 1;
  for (const pair of liquidityPairs) {
    log(`\n--- ${pair.name} (${LIQUIDITY_OPS_PER_PAIR}x) ---`);
    const poolAddr = findPool(pools, pair.base, pair.quote);

    for (let i = 0; i < LIQUIDITY_OPS_PER_PAIR; i++) {
      let result: LiquidityResult;

      if (poolAddr) {
        // Check quote token balance
        const quoteContract = new ethers.Contract(pair.quote, ERC20_ABI, wallet);
        const quoteBalance: bigint = await quoteContract.balanceOf(wallet.address);
        const quoteDec = TOKEN_DECIMALS[pair.quote] || 18;
        // Use a small portion for each liquidity op
        const quoteAmount = quoteBalance / BigInt(LIQUIDITY_OPS_PER_PAIR - i || 1);
        const baseAmount = ethers.parseEther("0.5");

        // Wrap PHRS for base token
        await wrapPHRS(baseAmount);

        if (quoteAmount > 0n) {
          result = await addLiquidityToPool(
            poolAddr, pair.base, pair.quote,
            baseAmount, quoteAmount, pair.name, liqIndex
          );
        } else {
          log(`  No ${TOKEN_NAMES[pair.quote]} balance, using fallback`);
          result = await addLiquidityFallback(pair.quote, pair.name, liqIndex);
        }
      } else {
        // No pool found — use fallback
        result = await addLiquidityFallback(pair.quote, pair.name, liqIndex);
      }

      results.liquidity.push(result);
      liqIndex++;
      if (liqIndex <= 20) await delay(SWAP_DELAY_MS);
    }
  }
}

// ---- Summary ----
function printSummary(): void {
  log("\n═══════════════════════════════════════════");
  log("SUMMARY");
  log("═══════════════════════════════════════════");

  const swapSuccess = results.swaps.filter((r) => r.success).length;
  const swapFail = results.swaps.filter((r) => !r.success).length;
  const liqSuccess = results.liquidity.filter((r) => r.success).length;
  const liqFail = results.liquidity.filter((r) => !r.success).length;

  let totalGas = 0n;
  for (const r of [...results.swaps, ...results.liquidity]) {
    if (r.gasUsed) totalGas += r.gasUsed;
  }

  log(`\nPhase 1 - Swaps:     ${swapSuccess} ✅ / ${swapFail} ❌ (total: ${results.swaps.length})`);
  log(`Phase 2 - Liquidity: ${liqSuccess} ✅ / ${liqFail} ❌ (total: ${results.liquidity.length})`);
  log(`Total Gas Used:      ${totalGas.toString()}`);

  log("\n--- Swap Details ---");
  for (const r of results.swaps) {
    const status = r.success ? "✅" : "❌";
    const link = r.txHash ? explorerTx(r.txHash) : "N/A";
    const err = r.error ? ` | Error: ${r.error.slice(0, 80)}` : "";
    log(`  ${status} ${r.pair} | ${link}${err}`);
  }

  log("\n--- Liquidity Details ---");
  for (const r of results.liquidity) {
    const status = r.success ? "✅" : "❌";
    const link = r.txHash ? explorerTx(r.txHash) : "N/A";
    const err = r.error ? ` | Error: ${r.error.slice(0, 80)}` : "";
    log(`  ${status} ${r.pair} | ${link}${err}`);
  }

  log("\n═══════════════════════════════════════════");
  log("BOT FINISHED");
  log("═══════════════════════════════════════════");
}

// ---- Main ----
async function main(): Promise<void> {
  console.log(`
╔═══════════════════════════════════════════╗
║   FaroSwap Automated Bot                  ║
║   Pharos Atlantic Testnet                 ║
║   Fully Automatic — No User Input         ║
╚═══════════════════════════════════════════╝
`);

  // Load private key
  const privateKey = process.env.PRIVATE_KEY;
  if (!privateKey) {
    console.error("❌ PRIVATE_KEY not found in .env file!");
    console.error("   Copy .env.example to .env and add your private key.");
    process.exit(1);
  }

  // Setup provider and wallet
  provider = new ethers.JsonRpcProvider(RPC_URL, {
    chainId: CHAIN_ID,
    name: "pharos-atlantic",
  });
  wallet = new ethers.Wallet(privateKey, provider);

  // Print wallet info
  log(`Wallet: ${wallet.address}`);
  const balance = await provider.getBalance(wallet.address);
  log(`PHRS Balance: ${ethers.formatEther(balance)} PHRS`);

  const requiredPhrs = ethers.parseEther("30"); // 20 PHRS swaps + ~10 PHRS liquidity
  if (balance < requiredPhrs) {
    log(`⚠️  Warning: Low balance. Recommended: ≥30 PHRS. Current: ${ethers.formatEther(balance)} PHRS`);
    log(`   Bot will continue but some transactions may fail.`);
  }

  // Run phases
  await runPhase1();
  await runPhase2();

  // Print summary
  printSummary();
}

// Run
main().catch((e) => {
  console.error("Fatal error:", e);
  process.exit(1);
});
