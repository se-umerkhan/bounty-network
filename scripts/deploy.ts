import "dotenv/config";
import hre from "hardhat";
import { createPublicClient, createWalletClient, custom, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

async function main() {
  const networkArg = process.argv.includes("--network")
    ? process.argv[process.argv.indexOf("--network") + 1]
    : undefined;

  const connection = await hre.network.connect(networkArg);
  const artifact = await hre.artifacts.readArtifact("BountyNetworkEscrow");

  const publicClient = createPublicClient({
    chain: connection.networkName === "sepolia" ? sepolia : undefined,
    transport: custom(connection.provider),
  });

  let walletClient;
  let deployerAddress: `0x${string}`;

  if (connection.networkName === "sepolia") {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk) {
      throw new Error(
        "Missing DEPLOYER_PRIVATE_KEY in environment. Add it to .env before deploying to Sepolia."
      );
    }
    const normalizedPk = (pk.startsWith("0x") ? pk : `0x${pk}`) as `0x${string}`;
    const account = privateKeyToAccount(normalizedPk);
    deployerAddress = account.address;
    walletClient = createWalletClient({
      account,
      chain: sepolia,
      transport: custom(connection.provider),
    });
  } else {
    walletClient = createWalletClient({
      transport: custom(connection.provider),
    });
    const [firstAccount] = await walletClient.getAddresses();
    deployerAddress = firstAccount;
  }

  const balance = await publicClient.getBalance({ address: deployerAddress });
  console.log(`Deploying BountyNetworkEscrow to "${connection.networkName}"...`);
  console.log(`Deployer: ${deployerAddress} (Balance: ${formatEther(balance)} ETH)`);

  if (connection.networkName === "sepolia" && balance === 0n) {
    throw new Error(
      `Deployer wallet ${deployerAddress} has 0 Sepolia ETH. Get test ETH from a Sepolia faucet before deploying.`
    );
  }

  const hash = await walletClient.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode as `0x${string}`,
    account: deployerAddress,
    chain: connection.networkName === "sepolia" ? sepolia : null,
  });

  console.log(`Deployment tx submitted: ${hash}`);
  if (connection.networkName === "sepolia") {
    console.log(`Track tx on Etherscan: https://sepolia.etherscan.io/tx/${hash}`);
  }

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (!receipt.contractAddress) {
    throw new Error("Contract deployment receipt did not return a contractAddress.");
  }

  console.log(`\nBountyNetworkEscrow deployed at: ${receipt.contractAddress}`);
  if (connection.networkName === "sepolia") {
    console.log(
      `Contract on Sepolia Etherscan: https://sepolia.etherscan.io/address/${receipt.contractAddress}`
    );
  }
  console.log(`\nNext step — add this to your .env file and restart the app:`);
  console.log(`VITE_BOUNTY_CONTRACT_ADDRESS=${receipt.contractAddress}`);
  await connection.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
