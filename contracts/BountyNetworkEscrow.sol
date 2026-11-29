// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title BountyNetworkEscrow
 * @notice Competitive micro-bounty escrow contract for Ethereum Sepolia.
 * @dev Enforces 48-hour max challenge duration, atomic bounty creation + funding,
 *      deadline-gated submissions, single-winner payout, and post-review refunds.
 */
contract BountyNetworkEscrow is ReentrancyGuard {
    uint256 public constant MIN_BOUNTY_DURATION = 1 hours;
    uint256 public constant MAX_BOUNTY_DURATION = 48 hours;
    uint256 public constant REVIEW_PERIOD = 72 hours;

    enum BountyStatus {
        Active,
        Completed,
        Refunded
    }

    struct Bounty {
        uint256 id;
        address creator;
        uint256 reward;
        uint256 createdAt;
        uint256 deadline;
        uint256 reviewDeadline;
        string metadataRef;
        bytes32 contentHash;
        address winner;
        uint256 winnerSubmissionId;
        BountyStatus status;
        uint256 submissionCount;
    }

    struct Submission {
        uint256 id;
        uint256 bountyId;
        address contributor;
        string submissionRef;
        bytes32 contentHash;
        uint256 submittedAt;
    }

    uint256 private _nextBountyId = 1;
    uint256 private _nextSubmissionId = 1;
    uint256 private _totalEscrowed;

    mapping(uint256 => Bounty) private _bounties;
    mapping(uint256 => Submission[]) private _bountySubmissions;
    mapping(uint256 => mapping(uint256 => uint256)) private _submissionIndex;
    mapping(uint256 => mapping(uint256 => bool)) private _submissionExists;
    mapping(uint256 => mapping(address => bool)) private _hasSubmitted;

    event BountyCreated(
        uint256 indexed bountyId,
        address indexed creator,
        uint256 reward,
        uint256 deadline,
        uint256 reviewDeadline,
        string metadataRef,
        bytes32 contentHash
    );

    event SubmissionReceived(
        uint256 indexed bountyId,
        uint256 indexed submissionId,
        address indexed contributor,
        string submissionRef,
        bytes32 contentHash,
        uint256 submittedAt
    );

    event WinnerSelected(
        uint256 indexed bountyId,
        uint256 indexed submissionId,
        address indexed winner,
        uint256 rewardAmount
    );

    event BountyRefunded(
        uint256 indexed bountyId,
        address indexed creator,
        uint256 refundAmount
    );

    error InvalidReward();
    error InvalidDuration();
    error EmptyMetadataReference();
    error BountyNotFound();
    error BountyNotActive();
    error UnauthorizedCreator();
    error CreatorCannotSubmit();
    error DeadlinePassed();
    error AlreadySubmitted();
    error SubmissionNotFound();
    error ReviewPeriodNotElapsed();
    error TransferFailed();

    /**
     * @notice Creates and funds a new micro-bounty in a single atomic transaction.
     * @param durationSeconds Challenge duration in seconds (1 hour to 48 hours).
     * @param metadataRef Off-chain metadata identifier (e.g. Supabase UUID or URI).
     * @param contentHash Keccak-256 hash of canonical bounty specification JSON.
     */
    function createAndFundBounty(
        uint256 durationSeconds,
        string calldata metadataRef,
        bytes32 contentHash
    ) external payable returns (uint256 bountyId) {
        if (msg.value == 0) revert InvalidReward();
        if (durationSeconds < MIN_BOUNTY_DURATION || durationSeconds > MAX_BOUNTY_DURATION) {
            revert InvalidDuration();
        }
        if (bytes(metadataRef).length == 0) revert EmptyMetadataReference();

        bountyId = _nextBountyId++;
        uint256 createdAt = block.timestamp;
        uint256 deadline = createdAt + durationSeconds;
        uint256 reviewDeadline = deadline + REVIEW_PERIOD;

        _bounties[bountyId] = Bounty({
            id: bountyId,
            creator: msg.sender,
            reward: msg.value,
            createdAt: createdAt,
            deadline: deadline,
            reviewDeadline: reviewDeadline,
            metadataRef: metadataRef,
            contentHash: contentHash,
            winner: address(0),
            winnerSubmissionId: 0,
            status: BountyStatus.Active,
            submissionCount: 0
        });

        _totalEscrowed += msg.value;

        emit BountyCreated(
            bountyId,
            msg.sender,
            msg.value,
            deadline,
            reviewDeadline,
            metadataRef,
            contentHash
        );
    }

    /**
     * @notice Submits a work reference and content hash before the bounty deadline.
     * @param bountyId Target bounty ID.
     * @param submissionRef Off-chain submission reference (e.g. Supabase submission ID or URI).
     * @param contentHash Keccak-256 hash of the submission deliverable payload.
     */
    function submitWork(
        uint256 bountyId,
        string calldata submissionRef,
        bytes32 contentHash
    ) external returns (uint256 submissionId) {
        Bounty storage bounty = _bounties[bountyId];
        if (bounty.id == 0) revert BountyNotFound();
        if (bounty.status != BountyStatus.Active) revert BountyNotActive();
        if (block.timestamp > bounty.deadline) revert DeadlinePassed();
        if (msg.sender == bounty.creator) revert CreatorCannotSubmit();
        if (_hasSubmitted[bountyId][msg.sender]) revert AlreadySubmitted();
        if (bytes(submissionRef).length == 0) revert EmptyMetadataReference();

        submissionId = _nextSubmissionId++;
        _hasSubmitted[bountyId][msg.sender] = true;

        Submission memory newSub = Submission({
            id: submissionId,
            bountyId: bountyId,
            contributor: msg.sender,
            submissionRef: submissionRef,
            contentHash: contentHash,
            submittedAt: block.timestamp
        });

        uint256 idx = _bountySubmissions[bountyId].length;
        _bountySubmissions[bountyId].push(newSub);
        _submissionIndex[bountyId][submissionId] = idx;
        _submissionExists[bountyId][submissionId] = true;
        bounty.submissionCount += 1;

        emit SubmissionReceived(
            bountyId,
            submissionId,
            msg.sender,
            submissionRef,
            contentHash,
            block.timestamp
        );
    }

    /**
     * @notice Selects a single winning submission and transfers the escrowed reward.
     * @param bountyId Target bounty ID.
     * @param submissionId Winning submission ID belonging to the bounty.
     */
    function selectWinner(
        uint256 bountyId,
        uint256 submissionId
    ) external nonReentrant {
        Bounty storage bounty = _bounties[bountyId];
        if (bounty.id == 0) revert BountyNotFound();
        if (msg.sender != bounty.creator) revert UnauthorizedCreator();
        if (bounty.status != BountyStatus.Active) revert BountyNotActive();
        if (!_submissionExists[bountyId][submissionId]) revert SubmissionNotFound();

        Submission memory winningSub = _bountySubmissions[bountyId][
            _submissionIndex[bountyId][submissionId]
        ];
        if (winningSub.contributor == bounty.creator) revert CreatorCannotSubmit();

        uint256 payout = bounty.reward;

        // Effects before external interaction
        bounty.status = BountyStatus.Completed;
        bounty.winner = winningSub.contributor;
        bounty.winnerSubmissionId = submissionId;
        _totalEscrowed -= payout;

        (bool sent, ) = payable(winningSub.contributor).call{value: payout}("");
        if (!sent) revert TransferFailed();

        emit WinnerSelected(bountyId, submissionId, winningSub.contributor, payout);
    }

    /**
     * @notice Refunds an uncompleted bounty back to the creator after expiry.
     * @dev If 0 submissions exist, refundable immediately after deadline.
     *      If submissions exist, refundable only after the 72-hour review period lapses.
     */
    function refundExpiredBounty(uint256 bountyId) external nonReentrant {
        Bounty storage bounty = _bounties[bountyId];
        if (bounty.id == 0) revert BountyNotFound();
        if (msg.sender != bounty.creator) revert UnauthorizedCreator();
        if (bounty.status != BountyStatus.Active) revert BountyNotActive();

        if (bounty.submissionCount == 0) {
            if (block.timestamp <= bounty.deadline) revert ReviewPeriodNotElapsed();
        } else {
            if (block.timestamp <= bounty.reviewDeadline) revert ReviewPeriodNotElapsed();
        }

        uint256 refundAmount = bounty.reward;

        // Effects before external interaction
        bounty.status = BountyStatus.Refunded;
        _totalEscrowed -= refundAmount;

        (bool sent, ) = payable(bounty.creator).call{value: refundAmount}("");
        if (!sent) revert TransferFailed();

        emit BountyRefunded(bountyId, bounty.creator, refundAmount);
    }

    function getBounty(uint256 bountyId) external view returns (Bounty memory) {
        if (_bounties[bountyId].id == 0) revert BountyNotFound();
        return _bounties[bountyId];
    }

    function getBountySubmissions(uint256 bountyId) external view returns (Submission[] memory) {
        if (_bounties[bountyId].id == 0) revert BountyNotFound();
        return _bountySubmissions[bountyId];
    }

    function hasContributorSubmitted(
        uint256 bountyId,
        address contributor
    ) external view returns (bool) {
        return _hasSubmitted[bountyId][contributor];
    }

    function bountyCount() external view returns (uint256) {
        return _nextBountyId - 1;
    }

    function totalEscrowed() external view returns (uint256) {
        return _totalEscrowed;
    }
}
