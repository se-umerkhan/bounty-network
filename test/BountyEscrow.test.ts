import assert from "node:assert/strict";
import { describe, it } from "node:test";
import hre from "hardhat";
import {
  createPublicClient,
  createWalletClient,
  custom,
  getContract,
  keccak256,
  parseEther,
  stringToHex,
} from "viem";

describe("BountyNetworkEscrow", () => {
  async function deployFixture() {
    const connection = await hre.network.connect();
    const artifact = await hre.artifacts.readArtifact("BountyNetworkEscrow");

    const publicClient = createPublicClient({
      transport: custom(connection.provider),
    });
    const walletClient = createWalletClient({
      transport: custom(connection.provider),
    });

    const accounts = await walletClient.getAddresses();
    const [creator, contributorA, contributorB, outsider] = accounts;

    const deployHash = await walletClient.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode as `0x${string}`,
      account: creator,
      chain: null,
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
    const contractAddress = receipt.contractAddress!;

    const contract = getContract({
      address: contractAddress,
      abi: artifact.abi,
      client: { public: publicClient, wallet: walletClient },
    });

    const advanceTime = async (seconds: number) => {
      await connection.provider.request({
        method: "evm_increaseTime",
        params: [seconds],
      });
      await connection.provider.request({
        method: "evm_mine",
        params: [],
      });
    };

    return {
      connection,
      publicClient,
      walletClient,
      contract,
      contractAddress,
      creator,
      contributorA,
      contributorB,
      outsider,
      advanceTime,
    };
  }

  it("creates and funds a bounty atomically and rejects invalid rewards or >48h durations", async () => {
    const { connection, publicClient, contract, creator } = await deployFixture();
    try {
      const contentHash = keccak256(stringToHex("bounty-spec-v1"));

      // Reject 0 ETH reward
      await assert.rejects(
        contract.write.createAndFundBounty(
          [BigInt(24 * 3600), "bounty-uuid-0", contentHash],
          { account: creator, value: 0n, chain: null }
        ),
        /InvalidReward/
      );

      // Reject > 48h duration (49 hours)
      await assert.rejects(
        contract.write.createAndFundBounty(
          [BigInt(49 * 3600), "bounty-uuid-49h", contentHash],
          { account: creator, value: parseEther("0.1"), chain: null }
        ),
        /InvalidDuration/
      );

      // Valid creation + funding
      const txHash = await contract.write.createAndFundBounty(
        [BigInt(24 * 3600), "bounty-uuid-1", contentHash],
        { account: creator, value: parseEther("0.5"), chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: txHash });

      const count = await contract.read.bountyCount();
      assert.equal(count, 1n);

      const escrowed = await contract.read.totalEscrowed();
      assert.equal(escrowed, parseEther("0.5"));

      const bounty = (await contract.read.getBounty([1n])) as {
        creator: string;
        reward: bigint;
        status: number;
      };
      assert.equal(bounty.creator.toLowerCase(), creator.toLowerCase());
      assert.equal(bounty.reward, parseEther("0.5"));
      assert.equal(bounty.status, 0); // Active
    } finally {
      await connection.close();
    }
  });

  it("allows multiple contributors before deadline and blocks creator, duplicates, and late submissions", async () => {
    const {
      connection,
      publicClient,
      contract,
      creator,
      contributorA,
      contributorB,
      advanceTime,
    } = await deployFixture();

    try {
      const hash = await contract.write.createAndFundBounty(
        [BigInt(6 * 3600), "bounty-uuid-2", keccak256(stringToHex("spec-2"))],
        { account: creator, value: parseEther("0.25"), chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash });

      // Creator cannot submit to own bounty
      await assert.rejects(
        contract.write.submitWork(
          [1n, "sub-creator", keccak256(stringToHex("self-entry"))],
          { account: creator, chain: null }
        ),
        /CreatorCannotSubmit/
      );

      // Contributor A submits
      const subA = await contract.write.submitWork(
        [1n, "sub-a-uuid", keccak256(stringToHex("entry-a"))],
        { account: contributorA, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: subA });

      // Duplicate submission from Contributor A blocked
      await assert.rejects(
        contract.write.submitWork(
          [1n, "sub-a-dup", keccak256(stringToHex("entry-a-2"))],
          { account: contributorA, chain: null }
        ),
        /AlreadySubmitted/
      );

      // Contributor B submits
      const subB = await contract.write.submitWork(
        [1n, "sub-b-uuid", keccak256(stringToHex("entry-b"))],
        { account: contributorB, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: subB });

      const submissions = (await contract.read.getBountySubmissions([1n])) as unknown[];
      assert.equal(submissions.length, 2);

      // Advance past 6h deadline
      await advanceTime(6 * 3600 + 10);

      // Late submission blocked
      await assert.rejects(
        contract.write.submitWork(
          [1n, "sub-late", keccak256(stringToHex("late"))],
          { account: creator, chain: null }
        )
      );
    } finally {
      await connection.close();
    }
  });

  it("releases reward to selected winner and blocks unauthorized, duplicate selection, or post-payout refund", async () => {
    const {
      connection,
      publicClient,
      contract,
      creator,
      contributorA,
      contributorB,
      outsider,
      advanceTime,
    } = await deployFixture();

    try {
      const reward = parseEther("1.0");
      const createHash = await contract.write.createAndFundBounty(
        [BigInt(12 * 3600), "bounty-uuid-3", keccak256(stringToHex("spec-3"))],
        { account: creator, value: reward, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: createHash });

      const subHashA = await contract.write.submitWork(
        [1n, "sub-1", keccak256(stringToHex("work-1"))],
        { account: contributorA, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: subHashA });

      const subHashB = await contract.write.submitWork(
        [1n, "sub-2", keccak256(stringToHex("work-2"))],
        { account: contributorB, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: subHashB });

      // Outsider cannot select winner
      await assert.rejects(
        contract.write.selectWinner([1n, 1n], { account: outsider, chain: null }),
        /UnauthorizedCreator/
      );

      const balanceBefore = await publicClient.getBalance({ address: contributorB });

      // Creator selects submission #2 (contributorB)
      const winHash = await contract.write.selectWinner([1n, 2n], {
        account: creator,
        chain: null,
      });
      await publicClient.waitForTransactionReceipt({ hash: winHash });

      const balanceAfter = await publicClient.getBalance({ address: contributorB });
      assert.equal(balanceAfter - balanceBefore, reward);

      // Second winner selection blocked
      await assert.rejects(
        contract.write.selectWinner([1n, 1n], { account: creator, chain: null }),
        /BountyNotActive/
      );

      // Refund blocked even after review period
      await advanceTime(100 * 3600);
      await assert.rejects(
        contract.write.refundExpiredBounty([1n], { account: creator, chain: null }),
        /BountyNotActive/
      );
    } finally {
      await connection.close();
    }
  });

  it("enforces review period before refunding expired bounties and prevents double refund", async () => {
    const {
      connection,
      publicClient,
      contract,
      creator,
      contributorA,
      outsider,
      advanceTime,
    } = await deployFixture();

    try {
      const reward = parseEther("0.4");
      const createHash = await contract.write.createAndFundBounty(
        [BigInt(6 * 3600), "bounty-uuid-4", keccak256(stringToHex("spec-4"))],
        { account: creator, value: reward, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: createHash });

      const subHash = await contract.write.submitWork(
        [1n, "sub-review", keccak256(stringToHex("work-review"))],
        { account: contributorA, chain: null }
      );
      await publicClient.waitForTransactionReceipt({ hash: subHash });

      // Advance just past 6h deadline (still inside 72h review window)
      await advanceTime(6 * 3600 + 60);

      await assert.rejects(
        contract.write.refundExpiredBounty([1n], { account: creator, chain: null }),
        /ReviewPeriodNotElapsed/
      );

      // Advance past 72h review period
      await advanceTime(72 * 3600 + 60);

      // Outsider cannot trigger refund
      await assert.rejects(
        contract.write.refundExpiredBounty([1n], { account: outsider, chain: null }),
        /UnauthorizedCreator/
      );

      // Creator refunds safely
      const refundHash = await contract.write.refundExpiredBounty([1n], {
        account: creator,
        chain: null,
      });
      await publicClient.waitForTransactionReceipt({ hash: refundHash });

      assert.equal(await contract.read.totalEscrowed(), 0n);

      // Double refund blocked
      await assert.rejects(
        contract.write.refundExpiredBounty([1n], { account: creator, chain: null }),
        /BountyNotActive/
      );
    } finally {
      await connection.close();
    }
  });
});
