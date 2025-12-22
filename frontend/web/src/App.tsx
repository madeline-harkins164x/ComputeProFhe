import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ComputeTask {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<ComputeTask[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newTaskData, setNewTaskData] = useState({ name: "", value: "", reward: "" });
  const [selectedTask, setSelectedTask] = useState<ComputeTask | null>(null);
  const [decryptedResult, setDecryptedResult] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const tasksPerPage = 5;
  const [stats, setStats] = useState({ totalTasks: 0, verifiedTasks: 0, totalReward: 0, avgComplexity: 0 });

  const { initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected || isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTasks([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const tasksList: ComputeTask[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          tasksList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setTasks(tasksList);
      updateStats(tasksList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTasks([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (taskList: ComputeTask[]) => {
    const totalTasks = taskList.length;
    const verifiedTasks = taskList.filter(t => t.isVerified).length;
    const totalReward = taskList.reduce((sum, t) => sum + t.publicValue2, 0);
    const avgComplexity = totalTasks > 0 ? taskList.reduce((sum, t) => sum + t.publicValue1, 0) / totalTasks : 0;
    setStats({ totalTasks, verifiedTasks, totalReward, avgComplexity });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create tasks" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createTask = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingTask(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating task with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const inputValue = parseInt(newTaskData.value) || 0;
      const businessId = `task-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, inputValue);
      const tx = await contract.createBusinessData(
        businessId,
        newTaskData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newTaskData.reward) || 0,
        0,
        "Compute Task"
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Task created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewTaskData({ name: "", value: "", reward: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTask(false); 
    }
  };

  const handleDecryptClick = async (taskId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(taskId);
  };

  const decryptData = async (taskId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(taskId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(taskId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(taskId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (error) {
      console.error('Error checking availability:', error);
    }
  };

  const filteredTasks = tasks.filter(task => 
    task.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    task.creator.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const indexOfLastTask = currentPage * tasksPerPage;
  const indexOfFirstTask = indexOfLastTask - tasksPerPage;
  const currentTasks = filteredTasks.slice(indexOfFirstTask, indexOfLastTask);
  const totalPages = Math.ceil(filteredTasks.length / tasksPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading ComputeProFhe...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>ComputeProFhe</h1>
          <p>Private P2P Computing Marketplace</p>
        </div>
        <div className="header-actions">
          <button onClick={checkAvailability} className="availability-btn">Check Availability</button>
          <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
            + New Task
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="dashboard-container">
        <div className="sidebar">
          <div className="stats-panel">
            <h3>Market Statistics</h3>
            <div className="stat-item">
              <span>Total Tasks</span>
              <strong>{stats.totalTasks}</strong>
            </div>
            <div className="stat-item">
              <span>Verified Tasks</span>
              <strong>{stats.verifiedTasks}</strong>
            </div>
            <div className="stat-item">
              <span>Total Reward</span>
              <strong>{stats.totalReward} ETH</strong>
            </div>
            <div className="stat-item">
              <span>Avg Complexity</span>
              <strong>{stats.avgComplexity.toFixed(1)}</strong>
            </div>
          </div>
          <div className="fhe-info-panel">
            <h3>FHE Process</h3>
            <div className="process-step">
              <div className="step-number">1</div>
              <div className="step-content">Encrypt Input</div>
            </div>
            <div className="process-step">
              <div className="step-number">2</div>
              <div className="step-content">Compute on Encrypted Data</div>
            </div>
            <div className="process-step">
              <div className="step-number">3</div>
              <div className="step-content">Generate Proof</div>
            </div>
            <div className="process-step">
              <div className="step-number">4</div>
              <div className="step-content">Verify on Chain</div>
            </div>
          </div>
        </div>

        <div className="main-content">
          <div className="search-section">
            <input 
              type="text" 
              placeholder="Search tasks or creators..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
            <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          <div className="tasks-grid">
            {currentTasks.length === 0 ? (
              <div className="no-tasks">
                <p>No compute tasks found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  {!isConnected ? "Connect to Create" : "Create First Task"}
                </button>
              </div>
            ) : currentTasks.map((task, index) => (
              <div 
                className={`task-card ${task.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedTask(task)}
              >
                <div className="task-header">
                  <h3>{task.name}</h3>
                  <span className={`status-badge ${task.isVerified ? "verified" : "pending"}`}>
                    {task.isVerified ? "✓ Verified" : "⏳ Pending"}
                  </span>
                </div>
                <div className="task-details">
                  <div className="detail-row">
                    <span>Reward:</span>
                    <strong>{task.publicValue2} ETH</strong>
                  </div>
                  <div className="detail-row">
                    <span>Creator:</span>
                    <span>{task.creator.substring(0, 6)}...{task.creator.substring(38)}</span>
                  </div>
                  <div className="detail-row">
                    <span>Created:</span>
                    <span>{new Date(task.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="task-actions">
                  {task.isVerified ? (
                    <button className="view-result-btn">Result: {task.decryptedValue}</button>
                  ) : (
                    <button 
                      className="decrypt-btn"
                      onClick={async (e) => {
                        e.stopPropagation();
                        const result = await handleDecryptClick(task.id);
                        if (result !== null) {
                          setDecryptedResult(result);
                        }
                      }}
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : "Decrypt Result"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {filteredTasks.length > tasksPerPage && (
            <div className="pagination">
              <button 
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="page-btn"
              >
                Previous
              </button>
              <span className="page-info">Page {currentPage} of {totalPages}</span>
              <button 
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="page-btn"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-task-modal">
            <div className="modal-header">
              <h2>Create Compute Task</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Input data will be encrypted with FHE (Integer only)</p>
              </div>
              <div className="form-group">
                <label>Task Name *</label>
                <input 
                  type="text" 
                  value={newTaskData.name} 
                  onChange={(e) => setNewTaskData({...newTaskData, name: e.target.value})} 
                  placeholder="Enter task name..." 
                />
              </div>
              <div className="form-group">
                <label>Input Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newTaskData.value} 
                  onChange={(e) => setNewTaskData({...newTaskData, value: e.target.value})} 
                  placeholder="Enter integer value..." 
                  step="1"
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted</div>
              </div>
              <div className="form-group">
                <label>Reward (ETH) *</label>
                <input 
                  type="number" 
                  min="0" 
                  step="0.01"
                  value={newTaskData.reward} 
                  onChange={(e) => setNewTaskData({...newTaskData, reward: e.target.value})} 
                  placeholder="Enter reward..." 
                />
                <div className="data-type-label">Public Data</div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createTask} 
                disabled={creatingTask || isEncrypting || !newTaskData.name || !newTaskData.value || !newTaskData.reward} 
                className="submit-btn"
              >
                {creatingTask || isEncrypting ? "Encrypting..." : "Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTask && (
        <div className="modal-overlay" onClick={() => setSelectedTask(null)}>
          <div className="task-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Task Details</h2>
              <button onClick={() => setSelectedTask(null)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="task-info">
                <div className="info-item">
                  <span>Name:</span>
                  <strong>{selectedTask.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedTask.creator}</strong>
                </div>
                <div className="info-item">
                  <span>Reward:</span>
                  <strong>{selectedTask.publicValue2} ETH</strong>
                </div>
                <div className="info-item">
                  <span>Created:</span>
                  <strong>{new Date(selectedTask.timestamp * 1000).toLocaleString()}</strong>
                </div>
              </div>
              <div className="data-section">
                <h3>Encrypted Data</h3>
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedTask.isVerified ? 
                      `${selectedTask.decryptedValue} (Verified)` : 
                      "🔒 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled">Connect to Decrypt</button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled">Initializing...</button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${selectedTask.isVerified ? 'decrypted' : ''}`}
                      onClick={async () => {
                        const result = await handleDecryptClick(selectedTask.id);
                        if (result !== null) {
                          setDecryptedResult(result);
                        }
                      }}
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : selectedTask.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                    </button>
                  )}
                </div>
              </div>
              {selectedTask.isVerified && (
                <div className="result-section">
                  <h3>Decrypted Result</h3>
                  <div className="result-display">
                    <div className="result-value">{selectedTask.decryptedValue}</div>
                    <div className="result-label">Computed Value</div>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedTask(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;