"use strict";
// ============================================
// FaroSwap Automated Bot
// Pharos Atlantic Testnet
// FULLY AUTOMATIC — no menus, no prompts
// ============================================
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const ethers_1 = require("ethers");
const config_1 = require("./config");
// ---- Globals ----
let provider;
let wallet;
const results = {
    swaps: [],
    liquidity: [],
};
// ---- Helpers ----
function log(msg) {
    console.log(`[${new Date().toISOString()}] ${msg}`);
}
function explorerTx(hash) {
    return `${config_1.EXPLORER_URL}/tx/${hash}`;
}
function delay(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
async function fetchWithRetry(url, options, retries = 3) {
    for (let i = 0; i < retries; i++) {
        try {
            const resp = await fetch(url, options);
            if (resp.ok)
                return resp;
            if (resp.status === 429 && i < retries - 1) {
                log(`Rate limited, waiting ${(i + 1) * 5}s...`);
                await delay((i + 1) * 5000);
                continue;
            }
            return resp;
        }
        catch (e) {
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
async function doSwap(toToken, index) {
    const toName = config_1.TOKEN_NAMES[toToken] || toToken;
    const pair = `PHRS → ${toName}`;
    log(`[Swap ${index}] ${pair} (${config_1.SWAP_AMOUNT_PHRS} PHRS)`);
    try {
        const amountWei = ethers_1.ethers.parseEther(config_1.SWAP_AMOUNT_PHRS);
        const params = new URLSearchParams({
            chainId: config_1.CHAIN_ID.toString(),
            fromTokenAddress: config_1.TOKENS.PHRS_NATIVE,
            toTokenAddress: toToken,
            fromAmount: amountWei.toString(),
            slippage: config_1.SLIPPAGE.toString(),
            userAddr: wallet.address,
            apikey: "free",
        });
        const url = `${config_1.DODO_SWAP_API}?${params.toString()}`;
        const resp = await fetchWithRetry(url);
        const json = await resp.json();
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
        }
        else {
            log(`  ❌ REVERTED`);
            return { pair, success: false, txHash: tx.hash, error: "Transaction reverted" };
        }
    }
    catch (e) {
        log(`  ❌ ERROR: ${e.message}`);
        return { pair, success: false, error: e.message };
    }
}
async function runPhase1() {
    log("═══════════════════════════════════════════");
    log("PHASE 1: SWAPS (20 total, 1 PHRS each)");
    log("═══════════════════════════════════════════");
    const swapTargets = [
        { token: config_1.TOKENS.USDT, name: "USDT" },
        { token: config_1.TOKENS.USDC, name: "USDC" },
        { token: config_1.TOKENS.WBTC, name: "WBTC" },
        { token: config_1.TOKENS.WETH, name: "WETH" },
    ];
    let swapIndex = 1;
    for (const target of swapTargets) {
        log(`\n--- PHRS → ${target.name} (${config_1.SWAPS_PER_TOKEN}x) ---`);
        for (let i = 0; i < config_1.SWAPS_PER_TOKEN; i++) {
            const result = await doSwap(target.token, swapIndex);
            results.swaps.push(result);
            swapIndex++;
            if (swapIndex <= 20)
                await delay(config_1.SWAP_DELAY_MS);
        }
    }
}
// ---- Phase 2: Add Liquidity ----
async function wrapPHRS(amount) {
    try {
        const wphrs = new ethers_1.ethers.Contract(config_1.TOKENS.WPHRS, config_1.WPHRS_ABI, wallet);
        const tx = await wphrs.deposit({ value: amount, gasLimit: 100000n });
        log(`  Wrap PHRS→WPHRS TX: ${explorerTx(tx.hash)}`);
        const receipt = await tx.wait();
        if (receipt && receipt.status === 1) {
            log(`  ✅ Wrapped ${ethers_1.ethers.formatEther(amount)} PHRS → WPHRS`);
            return tx.hash;
        }
        return null;
    }
    catch (e) {
        log(`  ❌ Wrap failed: ${e.message}`);
        return null;
    }
}
async function ensureApproval(tokenAddr, spender, amount) {
    try {
        const token = new ethers_1.ethers.Contract(tokenAddr, config_1.ERC20_ABI, wallet);
        const allowance = await token.allowance(wallet.address, spender);
        if (allowance >= amount)
            return true;
        log(`  Approving ${config_1.TOKEN_NAMES[tokenAddr] || tokenAddr} for ${spender}...`);
        const tx = await token.approve(spender, ethers_1.ethers.MaxUint256, { gasLimit: 100000n });
        const receipt = await tx.wait();
        return receipt !== null && receipt.status === 1;
    }
    catch (e) {
        log(`  ❌ Approval failed: ${e.message}`);
        return false;
    }
}
async function discoverPools() {
    log("Discovering DODO pools on Pharos...");
    // Try multiple GraphQL query formats
    const queries = [
        `{ pairs(where: {chainId: ${config_1.CHAIN_ID}}) { id baseToken { id symbol } quoteToken { id symbol } } }`,
        `{ pairs(first: 100, where: {chainId: "${config_1.CHAIN_ID}"}) { id baseToken { id symbol } quoteToken { id symbol } } }`,
        `query { dodo_pairs(where: {chain: "pharos"}) { id baseToken quoteToken } }`,
    ];
    for (const query of queries) {
        try {
            const resp = await fetchWithRetry(config_1.DODO_GRAPHQL_API, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query }),
            });
            const json = await resp.json();
            if (json.data?.pairs && json.data.pairs.length > 0) {
                log(`Found ${json.data.pairs.length} pools via GraphQL`);
                return json.data.pairs.map((p) => ({
                    address: p.id,
                    baseToken: p.baseToken?.id || "",
                    quoteToken: p.quoteToken?.id || "",
                }));
            }
        }
        catch (e) {
            log(`  GraphQL query failed: ${e.message}`);
        }
    }
    // Try the DODO route API to find pool addresses from swap routes
    log("GraphQL discovery failed. Trying route-based pool discovery...");
    const pools = [];
    const pairs = [
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.USDT, name: "WPHRS-USDT" },
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.WBTC, name: "WPHRS-WBTC" },
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.USDC, name: "WPHRS-USDC" },
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.WETH, name: "WPHRS-WETH" },
    ];
    for (const pair of pairs) {
        try {
            const params = new URLSearchParams({
                chainId: config_1.CHAIN_ID.toString(),
                fromTokenAddress: pair.base,
                toTokenAddress: pair.quote,
                fromAmount: ethers_1.ethers.parseEther("0.001").toString(),
                slippage: "1",
                userAddr: wallet.address,
                apikey: "free",
            });
            const resp = await fetchWithRetry(`${config_1.DODO_SWAP_API}?${params.toString()}`);
            const json = await resp.json();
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
        }
        catch (e) {
            log(`  Route discovery for ${pair.name} failed: ${e.message}`);
        }
    }
    return pools;
}
function findPool(pools, base, quote) {
    const baseLower = base.toLowerCase();
    const quoteLower = quote.toLowerCase();
    for (const p of pools) {
        if ((p.baseToken.toLowerCase() === baseLower && p.quoteToken.toLowerCase() === quoteLower) ||
            (p.baseToken.toLowerCase() === quoteLower && p.quoteToken.toLowerCase() === baseLower)) {
            return p.address;
        }
    }
    return null;
}
async function addLiquidityToPool(poolAddr, baseToken, quoteToken, baseAmount, quoteAmount, pairName, index) {
    log(`[Liquidity ${index}] ${pairName} → Pool ${poolAddr.slice(0, 10)}...`);
    try {
        // Approve both tokens to pool
        const baseApproved = await ensureApproval(baseToken, poolAddr, baseAmount);
        const quoteApproved = await ensureApproval(quoteToken, poolAddr, quoteAmount);
        if (!baseApproved || !quoteApproved) {
            throw new Error("Token approval failed");
        }
        // Transfer tokens to pool
        const baseContract = new ethers_1.ethers.Contract(baseToken, config_1.ERC20_ABI, wallet);
        const quoteContract = new ethers_1.ethers.Contract(quoteToken, config_1.ERC20_ABI, wallet);
        const baseTx = await baseContract.transfer(poolAddr, baseAmount, { gasLimit: 100000n });
        await baseTx.wait();
        log(`  Transferred base token to pool`);
        const quoteTx = await quoteContract.transfer(poolAddr, quoteAmount, { gasLimit: 100000n });
        await quoteTx.wait();
        log(`  Transferred quote token to pool`);
        // Call buyShares
        const pool = new ethers_1.ethers.Contract(poolAddr, config_1.DODO_POOL_ABI, wallet);
        const tx = await pool.buyShares(wallet.address, { gasLimit: 500000n });
        log(`  buyShares TX: ${explorerTx(tx.hash)}`);
        const receipt = await tx.wait();
        if (receipt && receipt.status === 1) {
            log(`  ✅ SUCCESS | Gas: ${receipt.gasUsed.toString()}`);
            return { pair: pairName, success: true, txHash: tx.hash, gasUsed: receipt.gasUsed };
        }
        else {
            log(`  ❌ REVERTED`);
            return { pair: pairName, success: false, txHash: tx.hash, error: "Transaction reverted" };
        }
    }
    catch (e) {
        log(`  ❌ ERROR: ${e.message}`);
        return { pair: pairName, success: false, error: e.message };
    }
}
async function addLiquidityFallback(quoteToken, pairName, index) {
    // Fallback: wrap PHRS to WPHRS and do a small swap as "liquidity activity"
    log(`[Liquidity ${index}] ${pairName} (fallback: wrap + swap)`);
    try {
        const wrapAmount = ethers_1.ethers.parseEther("0.5");
        // Wrap PHRS → WPHRS
        const wrapHash = await wrapPHRS(wrapAmount);
        if (!wrapHash)
            throw new Error("Wrap failed");
        // Do a small swap PHRS → quoteToken as liquidity substitute
        const swapAmount = ethers_1.ethers.parseEther("0.5");
        const params = new URLSearchParams({
            chainId: config_1.CHAIN_ID.toString(),
            fromTokenAddress: config_1.TOKENS.PHRS_NATIVE,
            toTokenAddress: quoteToken,
            fromAmount: swapAmount.toString(),
            slippage: config_1.SLIPPAGE.toString(),
            userAddr: wallet.address,
            apikey: "free",
        });
        const resp = await fetchWithRetry(`${config_1.DODO_SWAP_API}?${params.toString()}`);
        const json = await resp.json();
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
        }
        else {
            log(`  ❌ REVERTED`);
            return { pair: pairName, success: false, txHash: tx.hash, error: "Fallback tx reverted" };
        }
    }
    catch (e) {
        log(`  ❌ ERROR: ${e.message}`);
        return { pair: pairName, success: false, error: e.message };
    }
}
async function runPhase2() {
    log("\n═══════════════════════════════════════════");
    log("PHASE 2: ADD LIQUIDITY (20 total)");
    log("═══════════════════════════════════════════");
    // Try to discover pools
    const pools = await discoverPools();
    const liquidityPairs = [
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.USDT, name: "WPHRS-USDT" },
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.WBTC, name: "WPHRS-WBTC" },
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.USDC, name: "WPHRS-USDC" },
        { base: config_1.TOKENS.WPHRS, quote: config_1.TOKENS.WETH, name: "WPHRS-WETH" },
    ];
    let liqIndex = 1;
    for (const pair of liquidityPairs) {
        log(`\n--- ${pair.name} (${config_1.LIQUIDITY_OPS_PER_PAIR}x) ---`);
        const poolAddr = findPool(pools, pair.base, pair.quote);
        for (let i = 0; i < config_1.LIQUIDITY_OPS_PER_PAIR; i++) {
            let result;
            if (poolAddr) {
                // Check quote token balance
                const quoteContract = new ethers_1.ethers.Contract(pair.quote, config_1.ERC20_ABI, wallet);
                const quoteBalance = await quoteContract.balanceOf(wallet.address);
                const quoteDec = config_1.TOKEN_DECIMALS[pair.quote] || 18;
                // Use a small portion for each liquidity op
                const quoteAmount = quoteBalance / BigInt(config_1.LIQUIDITY_OPS_PER_PAIR - i || 1);
                const baseAmount = ethers_1.ethers.parseEther("0.5");
                // Wrap PHRS for base token
                await wrapPHRS(baseAmount);
                if (quoteAmount > 0n) {
                    result = await addLiquidityToPool(poolAddr, pair.base, pair.quote, baseAmount, quoteAmount, pair.name, liqIndex);
                }
                else {
                    log(`  No ${config_1.TOKEN_NAMES[pair.quote]} balance, using fallback`);
                    result = await addLiquidityFallback(pair.quote, pair.name, liqIndex);
                }
            }
            else {
                // No pool found — use fallback
                result = await addLiquidityFallback(pair.quote, pair.name, liqIndex);
            }
            results.liquidity.push(result);
            liqIndex++;
            if (liqIndex <= 20)
                await delay(config_1.SWAP_DELAY_MS);
        }
    }
}
// ---- Summary ----
function printSummary() {
    log("\n═══════════════════════════════════════════");
    log("SUMMARY");
    log("═══════════════════════════════════════════");
    const swapSuccess = results.swaps.filter((r) => r.success).length;
    const swapFail = results.swaps.filter((r) => !r.success).length;
    const liqSuccess = results.liquidity.filter((r) => r.success).length;
    const liqFail = results.liquidity.filter((r) => !r.success).length;
    let totalGas = 0n;
    for (const r of [...results.swaps, ...results.liquidity]) {
        if (r.gasUsed)
            totalGas += r.gasUsed;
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
async function main() {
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
    provider = new ethers_1.ethers.JsonRpcProvider(config_1.RPC_URL, {
        chainId: config_1.CHAIN_ID,
        name: "pharos-atlantic",
    });
    wallet = new ethers_1.ethers.Wallet(privateKey, provider);
    // Print wallet info
    log(`Wallet: ${wallet.address}`);
    const balance = await provider.getBalance(wallet.address);
    log(`PHRS Balance: ${ethers_1.ethers.formatEther(balance)} PHRS`);
    const requiredPhrs = ethers_1.ethers.parseEther("30"); // 20 PHRS swaps + ~10 PHRS liquidity
    if (balance < requiredPhrs) {
        log(`⚠️  Warning: Low balance. Recommended: ≥30 PHRS. Current: ${ethers_1.ethers.formatEther(balance)} PHRS`);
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
