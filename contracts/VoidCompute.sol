pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GhostComputingPool is ZamaEthereumConfig {
    
    struct ComputeTask {
        string taskId;                    
        euint32 encryptedData;        
        uint256 rewardAmount;          
        uint256 computeDeadline;          
        string taskDescription;            
        address taskCreator;               
        uint256 timestamp;             
        uint32 decryptedResult; 
        bool isVerified; 
    }
    

    mapping(string => ComputeTask) public computeTasks;
    
    string[] public taskIds;
    
    event ComputeTaskCreated(string indexed taskId, address indexed creator);
    event DecryptionVerified(string indexed taskId, uint32 decryptedResult);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createComputeTask(
        string calldata taskId,
        string calldata taskDescription,
        externalEuint32 encryptedData,
        bytes calldata inputProof,
        uint256 rewardAmount,
        uint256 computeDeadline
    ) external {
        require(bytes(computeTasks[taskId].taskDescription).length == 0, "Task already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedData, inputProof)), "Invalid encrypted input");
        
        computeTasks[taskId] = ComputeTask({
            taskId: taskId,
            encryptedData: FHE.fromExternal(encryptedData, inputProof),
            rewardAmount: rewardAmount,
            computeDeadline: computeDeadline,
            taskDescription: taskDescription,
            taskCreator: msg.sender,
            timestamp: block.timestamp,
            decryptedResult: 0,
            isVerified: false
        });
        
        FHE.allowThis(computeTasks[taskId].encryptedData);
        
        FHE.makePubliclyDecryptable(computeTasks[taskId].encryptedData);
        
        taskIds.push(taskId);
        
        emit ComputeTaskCreated(taskId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata taskId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(computeTasks[taskId].taskDescription).length > 0, "Task does not exist");
        require(!computeTasks[taskId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(computeTasks[taskId].encryptedData);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        computeTasks[taskId].decryptedResult = decodedValue;
        computeTasks[taskId].isVerified = true;
        
        emit DecryptionVerified(taskId, decodedValue);
    }
    
    function getEncryptedData(string calldata taskId) external view returns (euint32) {
        require(bytes(computeTasks[taskId].taskDescription).length > 0, "Task does not exist");
        return computeTasks[taskId].encryptedData;
    }
    
    function getComputeTask(string calldata taskId) external view returns (
        string memory taskDescription,
        uint256 rewardAmount,
        uint256 computeDeadline,
        address taskCreator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedResult
    ) {
        require(bytes(computeTasks[taskId].taskDescription).length > 0, "Task does not exist");
        ComputeTask storage task = computeTasks[taskId];
        
        return (
            task.taskDescription,
            task.rewardAmount,
            task.computeDeadline,
            task.taskCreator,
            task.timestamp,
            task.isVerified,
            task.decryptedResult
        );
    }
    
    function getAllTaskIds() external view returns (string[] memory) {
        return taskIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}