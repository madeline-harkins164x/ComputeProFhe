pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract ComputeProFhe is ZamaEthereumConfig {
    
    struct ComputeTask {
        string taskId;                  
        euint32 encryptedData;          
        uint256 computePrice;           
        uint256 depositAmount;          
        string computeRequirements;     
        address taskCreator;            
        uint256 creationTime;           
        uint32 decryptedResult; 
        bool isCompleted; 
    }
    

    mapping(string => ComputeTask) public computeTasks;
    
    string[] public taskIds;
    
    event ComputeTaskCreated(string indexed taskId, address indexed creator);
    event TaskCompleted(string indexed taskId, uint32 decryptedResult);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createComputeTask(
        string calldata taskId,
        externalEuint32 encryptedData,
        bytes calldata inputProof,
        uint256 computePrice,
        uint256 depositAmount,
        string calldata computeRequirements
    ) external {
        require(bytes(computeTasks[taskId].taskId).length == 0, "Task already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedData, inputProof)), "Invalid encrypted input");
        
        computeTasks[taskId] = ComputeTask({
            taskId: taskId,
            encryptedData: FHE.fromExternal(encryptedData, inputProof),
            computePrice: computePrice,
            depositAmount: depositAmount,
            computeRequirements: computeRequirements,
            taskCreator: msg.sender,
            creationTime: block.timestamp,
            decryptedResult: 0,
            isCompleted: false
        });
        
        FHE.allowThis(computeTasks[taskId].encryptedData);
        
        FHE.makePubliclyDecryptable(computeTasks[taskId].encryptedData);
        
        taskIds.push(taskId);
        
        emit ComputeTaskCreated(taskId, msg.sender);
    }
    
    function completeTask(
        string calldata taskId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(computeTasks[taskId].taskId).length > 0, "Task does not exist");
        require(!computeTasks[taskId].isCompleted, "Task already completed");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(computeTasks[taskId].encryptedData);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        computeTasks[taskId].decryptedResult = decodedValue;
        computeTasks[taskId].isCompleted = true;
        
        emit TaskCompleted(taskId, decodedValue);
    }
    
    function getEncryptedData(string calldata taskId) external view returns (euint32) {
        require(bytes(computeTasks[taskId].taskId).length > 0, "Task does not exist");
        return computeTasks[taskId].encryptedData;
    }
    
    function getComputeTask(string calldata taskId) external view returns (
        uint256 computePrice,
        uint256 depositAmount,
        string memory computeRequirements,
        address taskCreator,
        uint256 creationTime,
        bool isCompleted,
        uint32 decryptedResult
    ) {
        require(bytes(computeTasks[taskId].taskId).length > 0, "Task does not exist");
        ComputeTask storage task = computeTasks[taskId];
        
        return (
            task.computePrice,
            task.depositAmount,
            task.computeRequirements,
            task.taskCreator,
            task.creationTime,
            task.isCompleted,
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